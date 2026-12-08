import {
    PutObjectCommand,
    GetObjectCommand,
    DeleteObjectCommand
} from "@aws-sdk/client-s3";

import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createAudioStorageClient } from "./audio-storage-client";
import { env } from "./env";

const storage = createAudioStorageClient(env);

type UploadAudioOptions = {
    buffer: Buffer;
    key: string;
    contentType?: string;

};

export async function uploadAudio({
    buffer,
    key,
    contentType = "audio/wav",
}: UploadAudioOptions): Promise<void> {
    await storage.send(
        new PutObjectCommand({
            Bucket: env.R2_BUCKET_NAME,
            Key: key,
            Body: buffer,
            ContentType: contentType,
        }),
    );
};

export async function deleteAudio(key: string): Promise<void> {
    await storage.send(
        new DeleteObjectCommand({
            Bucket: env.R2_BUCKET_NAME,
            Key: key,
        }),
    );
};

export async function getSignedAudioUrl(key: string): Promise<string> {
    const command = new GetObjectCommand({
        Bucket: env.R2_BUCKET_NAME,
        Key: key,
    });
    return getSignedUrl(storage, command, { expiresIn: 3600 }); //1 hour
}
