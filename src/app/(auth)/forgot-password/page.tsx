import Link from "next/link";
export default function Forgot() {
  return (
    <main className="account-main" dir="rtl">
      <section className="account-card" aria-labelledby="forgot-title">
        <h1 id="forgot-title">استعادة كلمة المرور</h1>
        <p className="account-description">
          استعادة حساب الموظف تتم بمساعدة المالك. اطلب منه إصدار رابط استعادة من صفحة إدارة الموظفين.
        </p>
        <p className="account-description">
          لاستعادة حساب المالك، تواصل مع مسؤول استضافة ميدان لإصدار رابط مؤقت وآمن.
        </p>
        <Link className="account-link" href="/work">العودة إلى تسجيل الدخول</Link>
      </section>
    </main>
  );
}
