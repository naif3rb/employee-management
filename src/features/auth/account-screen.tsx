"use client";

import { ArrowRight, Boxes, Eye, EyeOff, HardHat, KeyRound, ShieldCheck, UserRound, Warehouse } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { setDemoRole, type DemoRole } from "./access";

export type AccountMode = "login" | "forgot" | "reset" | "activate" | "mfa";

const copy = {
  login: { title: "تسجيل الدخول", detail: "أدخل بيانات حسابك للوصول إلى مساحة العمليات.", action: "تسجيل الدخول" },
  forgot: { title: "نسيت كلمة المرور؟", detail: "أدخل بريد حساب العمل لطلب رابط إعادة تعيين كلمة المرور.", action: "طلب رابط الاستعادة" },
  reset: { title: "إعادة تعيين كلمة المرور", detail: "اختر كلمة مرور جديدة لحسابك.", action: "حفظ كلمة المرور" },
  activate: { title: "تفعيل الحساب", detail: "يبدأ تفعيل حساب العمل من رابط الدعوة الذي يرسله المالك.", action: "تفعيل الحساب" },
  mfa: { title: "التحقق بخطوتين", detail: "أدخل الرمز المكون من ستة أرقام من تطبيق المصادقة.", action: "تحقق" },
} satisfies Record<AccountMode, { title: string; detail: string; action: string }>;

export default function AccountScreen({ mode }: { mode: AccountMode }) {
  const [visible, setVisible] = useState(false);
  const [feedback, setFeedback] = useState("");
  const router = useRouter();
  const screen = copy[mode];
  const hasPassword = mode === "login" || mode === "reset" || mode === "activate";
  const confirmsPassword = mode === "reset" || mode === "activate";

  function enterDemo(role: DemoRole) {
    try {
      setDemoRole(role);
      router.replace("/demo");
    } catch {
      setFeedback("تعذّر بدء المعاينة. فعّل تخزين الجلسة في المتصفح ثم أعد المحاولة.");
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirmsPassword) {
      const form = new FormData(event.currentTarget);
      if (form.get("password") !== form.get("confirmation")) {
        setFeedback("كلمتا المرور غير متطابقتين.");
        return;
      }
    }
    const status = mode === "forgot"
      ? "لم يُرسل رابط. إرسال البريد يتطلب ربط خدمة حسابات ميدان."
      : "خدمة الحسابات غير متصلة بهذه المعاينة. يمكنك الدخول باستخدام أحد الحسابات التجريبية.";
    setFeedback(status);
    event.currentTarget.reset();
  }

  return (
    <main className="account-layout">
      <aside className="account-rail" aria-label="ميدان">
        <div className="account-brand"><span><Boxes size={26} aria-hidden="true" /></span><strong>ميدان</strong></div>
        <div className="account-rail-content">
          <div className="rail-icons" aria-hidden="true"><Warehouse size={36} /><span /><HardHat size={36} /></div>
          <h2>العمليات الميدانية</h2>
          <p>الطلبات والمهام والمخزون في مساحة عمل واحدة.</p>
        </div>
      </aside>
      <section className="account-main" aria-labelledby="account-title">
        <div className="account-card">
          {mode !== "login" && <Link className="account-back" href="/login"><ArrowRight size={17} aria-hidden="true" /> العودة لتسجيل الدخول</Link>}
          <div className="account-mark" aria-hidden="true">{mode === "mfa" ? <ShieldCheck size={25} /> : <KeyRound size={25} />}</div>
          <h1 id="account-title">{screen.title}</h1>
          <p className="account-description">{screen.detail}</p>
          <p className="account-preview-note">معاينة محلية. استخدم بيانات تجريبية فقط.</p>
          <form className="account-form" method="post" onSubmit={submit}>
            {(mode === "login" || mode === "forgot") && (
              <label htmlFor="account-email">البريد الإلكتروني
                <input id="account-email" name="email" type="email" autoComplete="username" dir="ltr" placeholder="name@example.com" required maxLength={254} />
              </label>
            )}
            {hasPassword && (
              <div className="account-password">
                <label htmlFor="account-password">{confirmsPassword ? "كلمة المرور الجديدة" : "كلمة المرور"}
                  <input id="account-password" name="password" type={visible ? "text" : "password"} dir="ltr" autoComplete={confirmsPassword ? "new-password" : "current-password"} minLength={confirmsPassword ? 8 : undefined} maxLength={128} required />
                </label>
                <button type="button" className="account-eye" aria-label={visible ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} onClick={() => setVisible(!visible)}>
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            )}
            {confirmsPassword && <label htmlFor="account-confirmation">تأكيد كلمة المرور
              <input id="account-confirmation" name="confirmation" type="password" dir="ltr" autoComplete="new-password" required minLength={8} maxLength={128} />
            </label>}
            {mode === "mfa" && <label htmlFor="account-code">رمز التحقق
              <input id="account-code" name="code" type="text" dir="ltr" inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" maxLength={6} required />
            </label>}
            {mode === "login" && <Link className="account-link" href="/forgot-password">نسيت كلمة المرور؟</Link>}
            <button type="submit" className="primary account-submit">{screen.action}</button>
          </form>
          {feedback && <p className="account-feedback" role="status">{feedback}</p>}
          {mode === "login" && (
            <>
              <Link className="account-link" href="/work">الدخول إلى المهام المشتركة</Link>
              <div className="account-demo">
                <p>الدخول التجريبي</p>
                <div>
                  <button type="button" onClick={() => enterDemo("owner")}><ShieldCheck size={18} /> تجربة المالك</button>
                  <button type="button" onClick={() => enterDemo("employee")}><UserRound size={18} /> تجربة العامل</button>
                </div>
              </div>
              <div className="account-activation">
                <Link className="account-link" href="/activate">تفعيل حساب العمل</Link>
                <Link className="account-link" href="/mfa">معاينة التحقق بخطوتين</Link>
              </div>
            </>
          )}
          {mode === "forgot" && <Link className="account-link account-activation" href="/reset-password">معاينة صفحة إعادة التعيين</Link>}
        </div>
      </section>
    </main>
  );
}
