import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

// A tone, not a person's voice. The smoke test checks plumbing, not TTS quality.
export function fixtureWav(seconds, frequency) {
    const sampleRate = 24_000;
    const frames = Math.round(seconds * sampleRate);
    const wav = Buffer.alloc(44 + frames * 2);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(sampleRate, 24);
    wav.writeUInt32LE(sampleRate * 2, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(frames * 2, 40);
    for (let i = 0; i < frames; i++) {
        wav.writeInt16LE(Math.round(1800 * Math.sin(2 * Math.PI * frequency * i / sampleRate)), 44 + i * 2);
    }
    return wav;
}

export async function runVoicePackSmoke({ origin, voiceId, owner, reporter, moderator, fetchImpl = fetch }) {
    const base = new URL(origin);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
    assert.ok(base.protocol === "https:" || (local && base.protocol === "http:"), "Use HTTPS outside localhost");
    assert.ok(!base.username && !base.password && base.pathname === "/" && !base.search && !base.hash, "Use a bare staging origin");
    assert.ok(!["textone.id.vn", "www.textone.id.vn", "textone1-dtug20s-projects.vercel.app"].includes(base.hostname),
        "Do not run the write smoke test against production");
    assert.ok(voiceId && owner && reporter && moderator, "A fresh test voice ID and all three session tokens are required");
    assert.equal(new Set([owner, reporter, moderator]).size, 3, "Use distinct sessions");

    const endpoint = "/api/voice-packs";
    const demo = fixtureWav(1, 330);
    const publish = { voiceId, license: "CC-BY-4.0", attribution: "Synthetic staging smoke fixture", consent: true, demoBase64: demo.toString("base64") };
    async function request(path, { method = "GET", token, json, headers = {}, status, label }) {
        const response = await fetchImpl(new URL(path, base), {
            method, redirect: "manual", signal: AbortSignal.timeout(30_000),
            headers: { ...headers, ...(token && { Authorization: `Bearer ${token}` }), ...(json && { "Content-Type": "application/json" }) },
            ...(json && { body: JSON.stringify(json) }),
        });
        if (response.status !== status) {
            await response.body?.cancel();
            throw new Error(`${label}: expected HTTP ${status}, received ${response.status}`);
        }
        return response;
    }

    let path;
    let hidden = false;
    try {
        await request(endpoint, { method: "POST", json: publish, status: 401, label: "Anonymous publish" });
        const created = await request(endpoint, { method: "POST", token: owner, json: publish, status: 201, label: "Publish a fresh fixture" });
        const { id } = await created.json();
        assert.match(id, /^[\w-]{1,80}$/);
        path = `${endpoint}/${id}`;

        const repeated = await request(endpoint, { method: "POST", token: owner, json: publish, status: 200, label: "Repeat publication" });
        assert.deepEqual(await repeated.json(), { id, reused: true });

        const manifest = await (await request(`${path}/manifest`, { status: 200, label: "Anonymous manifest" })).json();
        assert.equal(manifest.id, id);
        assert.equal(manifest.attribution, publish.attribution);
        const reference = Buffer.from(await (await request(`${path}/reference`, { status: 200, label: "Anonymous WAV" })).arrayBuffer());
        assert.equal(manifest.reference.sizeBytes, reference.length);
        assert.equal(manifest.reference.sha256, createHash("sha256").update(reference).digest("hex"));
        const preview = await request(`${path}/reference?sample=demo`, {
            headers: { Range: "bytes=0-43" }, status: 206, label: "Anonymous demo byte range",
        });
        assert.equal(preview.headers.get("content-range"), `bytes 0-43/${demo.length}`);
        assert.deepEqual(Buffer.from(await preview.arrayBuffer()), demo.subarray(0, 44));
        const fullDemo = await request(`${path}/reference?sample=demo`, { status: 200, label: "Anonymous full demo" });
        assert.deepEqual(Buffer.from(await fullDemo.arrayBuffer()), demo);

        const report = { reason: "other", details: "Synthetic staging smoke test." };
        await request(`${path}/report`, { method: "POST", json: report, status: 401, label: "Anonymous report" });
        for (const label of ["Report", "Repeat report"]) {
            await request(`${path}/report`, { method: "POST", token: reporter, json: report, status: 204, label });
        }
        const hide = { action: "hide" };
        await request(`${path}/moderate`, { method: "POST", token: reporter, json: hide, status: 404, label: "Non-moderator cannot hide" });
        await request(`${path}/moderate`, { method: "POST", token: moderator, json: hide, status: 204, label: "Moderator hides pack" });
        hidden = true;
        for (const suffix of ["/manifest", "/reference", "/reference?sample=demo"]) {
            await request(path + suffix, { status: 404, label: `Hidden pack ${suffix}` });
        }
        await request(endpoint, { method: "POST", token: owner, json: publish, status: 409, label: "Hidden source cannot be republished" });
        return id;
    } finally {
        if (path && !hidden) {
            await request(path, { method: "DELETE", token: owner, status: 204, label: "Remove test pack after failure" })
                .catch(() => console.error("Could not remove the test pack after the failed check:", path));
        }
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    runVoicePackSmoke({
        origin: process.env.VOICE_PACK_STAGING_ORIGIN,
        voiceId: process.env.VOICE_PACK_STAGING_VOICE_ID,
        owner: process.env.VOICE_PACK_SMOKE_OWNER_TOKEN,
        reporter: process.env.VOICE_PACK_SMOKE_REPORTER_TOKEN,
        moderator: process.env.VOICE_PACK_SMOKE_MODERATOR_TOKEN,
    }).then((id) => console.log(`Voice pack smoke passed; fixture ${id} is hidden.`))
        .catch((error) => { console.error(error.message); process.exitCode = 1; });
}
