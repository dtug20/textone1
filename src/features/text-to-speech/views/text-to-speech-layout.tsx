import { PageHeader } from "@/components/page-header";
import { getI18n } from "@/i18n/server";

export async function TextToSpeechLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const { t } = await getI18n();

    return (
        <div className="flex h-full min-h-0 flex-col overflow-hidden">
            <PageHeader title={t("tts.title")} />
            {children}
        </div>
    );
}
