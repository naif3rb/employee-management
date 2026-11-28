import Link from "next/link";
import {forgot} from "@/app/work/actions";
export default async function Forgot({searchParams}:{searchParams:Promise<{sent?:string}>}){
  return <main className="account-main"><section className="account-card"><h1>نسيت كلمة المرور</h1>
  <p>إذا لم تضف بريدًا، اطلب رابط استعادة خاصًا من مالك المؤسسة.</p>
  {(await searchParams).sent && <p role="status">إذا كان البريد مؤهلًا للإرسال فستصلك رسالة الاستعادة.</p>}
  <form className="account-form" action={forgot}><label>البريد الإلكتروني<input name="email" type="email" required/></label><button>طلب رابط الاستعادة</button></form>
  <Link href="/work">تسجيل الدخول</Link></section></main>;
}
