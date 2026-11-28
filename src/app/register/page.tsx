import Link from "next/link";
import { register } from "../work/actions";

export default async function Register({ searchParams }: {searchParams: Promise<{error?: string}>}) {
  const { error } = await searchParams;
  return <main className="account-main"><section className="account-card">
    <h1>إنشاء حساب موظف</h1><p>بعد التسجيل يراجع المالك طلبك.</p>
    {error && <p role="alert">{error === "limited" ? "محاولات كثيرة. حاول بعد دقيقة." : error === "setup" ? "خدمة التسجيل غير مهيأة." : "تعذر التسجيل. تحقق من الاسم وتطابق كلمتي المرور أو جرّب اسم مستخدم آخر."}</p>}
    <form className="account-form" action={register}>
      <label>الاسم الكامل بالإنجليزية<input name="name" autoComplete="name" required maxLength={100}/></label>
      <label>اسم المستخدم<input name="username" dir="ltr" autoComplete="username" pattern="[a-zA-Z0-9_]{3,32}" required/></label>
      <small>من 3 إلى 32 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية.</small>
      <label>البريد الإلكتروني (اختياري)<input type="email" autoComplete="email" name="email"/></label>
      <label>كلمة المرور (10 أحرف على الأقل)<input type="password" autoComplete="new-password" name="password" minLength={10} required/></label>
      <label>تأكيد كلمة المرور<input type="password" autoComplete="new-password" name="confirm" required/></label>
      <button className="primary">إرسال الطلب</button>
    </form><Link href="/work">العودة إلى الدخول</Link>
  </section></main>;
}
