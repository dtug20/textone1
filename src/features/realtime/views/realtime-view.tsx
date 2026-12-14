import { RealtimeSetup, type RealtimeVoiceOption } from "../components/realtime-setup";

export function RealtimeView({ voices }: { voices: RealtimeVoiceOption[] }) {
    return (
        <div className="min-h-0 flex-1 overflow-y-auto p-3 lg:p-6">
            <RealtimeSetup voices={voices} />
        </div>
    );
}
