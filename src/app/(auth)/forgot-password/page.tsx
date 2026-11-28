import Link from "next/link";
export default async function Forgot({searchParams}:{searchParams:Promise<{sent?:string}>}){
  return <main className="account-main"><section className="account-card"><h1>نسيت كلمة المرور</h1>
  <p>لا ترسل هذه النسخة روابط عبر البريد. اطلب من المالك إصدار رابط استعادة خاصًا لحسابك.</p>
  {(await searchParams).sent && <p role="status">أرسل طلب الاستعادة إلى مالك المؤسسة.</p>}
  <Link href="/work">تسجيل الدخول</Link></section></main>;
}
