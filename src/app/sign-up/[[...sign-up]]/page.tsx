import { SignUp } from "@clerk/nextjs";
import { LanguageSwitcher } from "@/components/language-switcher";


export default function SignUpPage() {
    return (
        <div className="flex min-h-screen items-center justify-center bg-background">
            <LanguageSwitcher className="fixed right-4 top-4" />
            <SignUp
                appearance={{
                    elements: {
                        rootBox: "mx-auto",
                        card: "shadow-lg",
                    },
                }}
            />
        </div>
    );
}
