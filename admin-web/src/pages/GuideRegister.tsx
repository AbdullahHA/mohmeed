// Guides apply from inside the app with their own account (0076), so this
// public link only sends people there.
const APP_STORE_URL = 'https://apps.apple.com/app/id6828879673';

export default function GuideRegister() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="surface-card w-full max-w-md p-6 text-center">
        <h1 className="mb-2 text-xl font-bold text-foreground">انضم كمرشد سياحي</h1>
        <p className="mb-6 text-sm leading-7 text-muted-foreground">
          التسجيل من داخل تطبيق يلا نسافر: حمّل التطبيق، سجّل حسابك، وافتح "المرشدون السياحيون" من الصفحة الرئيسية ثم اضغط
          "أنت مرشد سياحي؟ سجّل معنا".
        </p>
        <a
          href={APP_STORE_URL}
          className="inline-block rounded-full whitespace-nowrap bg-primary px-5 py-3 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          فتح التطبيق في App Store
        </a>
      </div>
    </div>
  );
}
