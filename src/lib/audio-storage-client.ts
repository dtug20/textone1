import { S3Client } from "@aws-sdk/client-s3";
import { z } from "zod";

export function audioStorageEnvShape(endpoint: string | undefined) {
    return {
        S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
        S3_REGION: endpoint ? z.string().trim().min(1) : z.string().trim().min(1).optional(),
        R2_ACCOUNT_ID: endpoint ? z.string().min(1).optional() : z.string().min(1),
        R2_ACCESS_KEY_ID: z.string().min(1),
        R2_SECRET_ACCESS_KEY: z.string().min(1),
        R2_BUCKET_NAME: z.string().min(1),
    };
}

interface AudioStorageEnvironment {
    S3_ENDPOINT?: string;
    S3_REGION?: string;
    R2_ACCOUNT_ID?: string;
    R2_ACCESS_KEY_ID: string;
    R2_SECRET_ACCESS_KEY: string;
}

export function createAudioStorageClient(config: AudioStorageEnvironment) {
    const credentials = {
        accessKeyId: config.R2_ACCESS_KEY_ID,
        secretAccessKey: config.R2_SECRET_ACCESS_KEY,
    };

    if (config.S3_ENDPOINT) {
        return new S3Client({
            endpoint: config.S3_ENDPOINT,
            region: config.S3_REGION,
            credentials,
            forcePathStyle: true,
            requestChecksumCalculation: "WHEN_REQUIRED",
            responseChecksumValidation: "WHEN_REQUIRED",
        });
    }

    return new S3Client({
        endpoint: `https://${config.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        region: "auto",
        credentials,
    });
}
