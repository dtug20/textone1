import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { SavedVideoPlayer, type SavedVideoSegment } from "../components/saved-video-player";

export type VideoDetailData = {
    id: string;
    title: string;
    source: string;
    target: string;
    sourceUrl: string;
};

export async function VideoDetailView({ video, segments }: { video: VideoDetailData; segments: SavedVideoSegment[] }) {
    const { t } = await getI18n();
    return <main className="mx-auto w-full max-w-6xl space-y-6 p-5 lg:p-10">
        <Link href="/videos" className="text-sm text-muted-foreground">{t("videos.back")}</Link>
        <header>
            <h1 className="text-2xl font-semibold tracking-tight">{video.title}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{video.source.toUpperCase()} → {video.target.toUpperCase()} · {t("videos.segmentsSaved", { count: segments.length })} · <a href={video.sourceUrl} target="_blank" rel="noreferrer" className="underline">{t("videos.openSource")}</a></p>
        </header>
        {segments.length ? <SavedVideoPlayer segments={segments} title={video.title} /> : <div className="rounded-xl border p-8"><p>{t("videos.noSegments")}</p><Link href={`/videos/${video.id}`} className="mt-4 inline-block underline">{t("videos.reload")}</Link></div>}
        <p className="text-xs leading-6 text-muted-foreground">{t("videos.footnote")}</p>
    </main>;
}
