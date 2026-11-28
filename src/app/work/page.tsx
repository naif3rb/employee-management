import {Finance} from "./finance";
import {reviewTask} from "./entry-actions";
import {Entry} from "./entry";
import {RecoveryLink, LoginPassword} from "@/features/auth/password-controls";
import Link from "next/link";
import { googleMapsLink } from "@/features/operations/model";
import { workClient } from "@/features/shared-work/supabase";
import { advanceTask, endSessions, assignTask, reviewEmployee, signIn, signOut } from "./actions";

const notices: Record<string, string> = {
  payment_failed:"تعذّر تسجيل الدفعة. تحقق من الرصيد والتاريخ.", saved:"تم الحفظ.", duplicate:"هذا الرمز أو الطلب مسجل مسبقًا.", entry_invalid:"تعذّر الحفظ. تحقق من البيانات وتطابق المشروع مع الجهة والكمية المتاحة للإسناد.",
  registered: "تم تسجيل طلبك. ادخل باسم المستخدم لمتابعة حالته.", verify: "راجع بريدك لتأكيد الحساب ثم سجّل الدخول.",
  setup: "يتطلب العمل المشترك إعداد اتصال Supabase.",
  login: "تعذّر تسجيل الدخول. راجع بيانات الحساب.",
  invalid: "أدخل عنوان المهمة ورابط Google Maps صالحًا عند إضافة الموقع.",
  save: "تعذّر حفظ التغيير. تحقق من الصلاحية أو حدّث الصفحة.",
  assigned: "تم إسناد المهمة.",
};

export default async function SharedWorkPage({ searchParams }: { searchParams: Promise<{ notice?: string; section?: string }> }) {
  const { notice, section } = await searchParams;
  const feedback = notice && Object.hasOwn(notices, notice) ? notices[notice] : undefined;
  const client = await workClient();
  if (!client) return <main className="content"><h1>مهام ميدان المشتركة</h1><p>{notices.setup}</p></main>;

  const { data: { user } } = await client.auth.getUser();
  if (!user) return <main className="account-layout">
    <aside className="account-rail"><div className="account-brand"><strong>ميدان</strong></div></aside>
    <section className="account-main"><div className="account-card"><h1>دخول حساب العمل</h1>
    <p className="account-description">سجّل الدخول بحساب المؤسسة للوصول إلى المهام المشتركة.</p>
    {feedback && <p role="status">{feedback}</p>}
    <form className="account-form" action={signIn}>
      <label>اسم المستخدم أو البريد الإلكتروني<input type="text" name="email" autoComplete="username" required /></label>
      <LoginPassword/>
      <button className="primary">دخول</button>
    </form>
    <Link href="/forgot-password">نسيت كلمة المرور</Link> · <Link href="/register">إنشاء حساب موظف</Link></div></section>
  </main>;

  const { data: member, error: memberError } = await client.from("members").select("name,role,status").eq("id", user.id).maybeSingle();
  const statusLabels: Record<string,string> = {pending:"بانتظار الموافقة",rejected:"الحساب مرفوض",suspended:"الحساب موقوف مؤقتًا",disabled:"الحساب معطّل",approved:"معتمد"};
  if (member && member.status !== "approved") return <main className="account-main"><section className="account-card"><h1>{statusLabels[member.status]}</h1><form action={signOut}><button>تسجيل الخروج</button></form></section></main>;
  const owner = member?.role === "owner";
  const [tasks, workers, customers, projects, orders, warehouses] = member ? await Promise.all([
    client.from("shared_tasks").select("id,title,order_id,instructions,worker_id,deadline,map_url,status").order("created_at", { ascending: false }),
    owner ? client.from("members").select("id,name").eq("role", "employee").eq("status","approved").order("name") : Promise.resolve({ data: [], error: null }),
    owner ? client.from("customers").select("id", { count: "exact", head: true }) : Promise.resolve({ count: null, error: null }),
    owner ? client.from("projects").select("id", { count: "exact", head: true }) : Promise.resolve({ count: null, error: null }),
    owner ? client.from("orders").select("id", { count: "exact", head: true }) : Promise.resolve({ count: null, error: null }),
    owner ? client.from("warehouses").select("id", { count: "exact", head: true }) : Promise.resolve({ count: null, error: null }),
  ]) : [
    { data: [], error: null }, { data: [], error: null },
    { count: null, error: null }, { count: null, error: null },
    { count: null, error: null }, { count: null, error: null },
  ];

  const sections = [
    ["customers","الجهات العميلة","legal_name","customer_code"],
    ["projects","المشاريع","name","project_code"],
    ["orders","الطلبات","order_number","operations_status"],
    ["warehouses","المستودعات","name","city"],
    ["products","المنتجات","name","sku"],
    ["inventory_movements","حركة المخزون","notes","quantity"],
    ["members","فريق العمل","name","role"],
  ] as const;
  const team = owner ? (await client.from("members").select("id,name,status,decided_at").eq("role","employee").order("name")).data ?? [] : [];
  const showTeam = owner && section === "members";
  const logins: {id:string;last_login:string|null}[] = showTeam ? (await client.rpc("employee_logins")).data ?? [] : [];
  const audit = showTeam ? (await client.from("audit_events").select("id,event_type,entity_id,created_at,details").eq("entity_type","member").order("created_at",{ascending:false}).limit(100)).data ?? [] : [];
  const requests = <section className="team-manager"><h2>طلبات التسجيل وإدارة الموظفين</h2>{team.map(person =>
    <article className="panel employee-card" key={person.id}><header><strong>{person.name}</strong><span>{statusLabels[person.status]}</span></header><form className="account-form" action={reviewEmployee}>
      <input type="hidden" name="id" value={person.id}/><input type="hidden" name="status" value={person.status}/>
      <label>اسم الموظف<input name="name" defaultValue={person.name} required maxLength={100}/></label>
      {person.decided_at && <p>آخر قرار: {new Date(person.decided_at).toLocaleDateString("ar-SA")}</p>}
      <p>آخر دخول: {logins.find(row=>row.id===person.id)?.last_login ? new Date(logins.find(row=>row.id===person.id)!.last_login!).toLocaleString("ar-SA") : "لا يوجد دخول مسجل"}</p><div className="employee-actions"><button name="decision" value={person.status}>حفظ الاسم</button>
      {person.status !== "approved" && <button name="decision" value="approved">اعتماد وتفعيل</button>}
      {person.status === "pending" && <button name="decision" value="rejected">رفض</button>}
      {person.status === "approved" && <><button name="decision" value="suspended">إيقاف مؤقت</button><button name="decision" value="disabled">تعطيل</button></>}
    </div></form><div className="employee-security"><form action={endSessions}><input type="hidden" name="id" value={person.id}/><button>إنهاء الجلسات</button></form><RecoveryLink id={person.id}/></div></article>)}<h2>سجل العمليات</h2>{!audit.length && <p className="empty">لا توجد عمليات مسجلة بعد.</p>}{audit.map(event=><p key={event.id}>{team.find(p=>p.id===event.entity_id)?.name} · {event.event_type} · {event.details?.to && statusLabels[event.details.to]} · {new Date(event.created_at).toLocaleString("ar-SA")}</p>)}</section>;
  const active = owner ? sections.find(([key]) => key === section) : undefined;
  const records = active ? await client.from(active[0]).select([active[2], active[3]].join(",")).order(active[2]) : null;
  const labels: Record<string,string> = {owner:"مالك", employee:"عامل", open:"مفتوح", closed:"مغلق", completed:"مكتمل", in_progress:"قيد التنفيذ", cancelled:"ملغى"};
  const rows = (records?.data ?? []) as unknown as Record<string,string | number | null>[];
  if (owner) return <div className="live-shell"><aside className="live-nav"><strong>ميدان</strong><small>إدارة العمليات</small><nav aria-label="التنقل الرئيسي"><Link href="/work">الرئيسية</Link>{sections.map(([key,label]) => <Link aria-current={section === key ? "page" : undefined} key={key} href={"/work?section="+key}>{label}{key === "members" && team.some(person => person.status === "pending") && " • طلبات جديدة"}</Link>)}<Link href="/work?section=finance" aria-current={section==="finance" ? "page" : undefined}>المالية والتحصيل</Link><Link href="/work?section=tasks">المهام الميدانية</Link></nav><form action={signOut}><button>تسجيل الخروج</button></form></aside><main className="content live-body">{active ? <><div className="page-heading"><h1>{active[1]}</h1></div>{feedback && <p role="status">{feedback}</p>}{showTeam && requests}<Entry section={active[0]}/><section className="panel">{records?.error ? <p className="empty">تعذّر تحميل السجلات.</p> : <div className="table-scroll"><table><thead><tr><th>{active[0]==="orders" ? "رقم الطلب" : active[0]==="inventory_movements" ? "الحركة" : "الاسم"}</th><th>{{customers:"رمز الجهة",projects:"رمز المشروع",orders:"الحالة",warehouses:"المدينة",products:"رمز المنتج",inventory_movements:"الكمية",members:"الدور"}[active[0]]}</th></tr></thead><tbody>{rows.map((row,i)=><tr key={i}><td>{row[active[2]] ?? "—"}</td><td>{labels[String(row[active[3]])] ?? row[active[3]] ?? "—"}</td></tr>)}</tbody></table>{!rows.length && <p className="empty">لا توجد سجلات.</p>}</div>}</section></> : section==="finance" ? <>{feedback && <p role="status">{feedback}</p>}<Finance/></> : workContent()}</main></div>;
  return <main className="content">{workContent()}</main>;
  function workContent() {
    return <>
    <div className="page-heading"><div><p className="kicker">ميدان</p><h1>{owner ? section === "tasks" ? "المهام الميدانية" : "الرئيسية" : "مهامي"}</h1>{owner && <p>ملخص الإدارة والعمليات المرتبطة بقاعدة البيانات.</p>}</div><form action={signOut}><button className="text-btn">تسجيل الخروج</button></form></div>
    {feedback && <p role="status">{feedback}</p>}
    {memberError || tasks.error || workers.error || customers.error || projects.error || orders.error || warehouses.error ? <p role="alert">تعذّر تحميل بيانات العمل.</p>
      : !member ? <p>ينتظر الحساب تفعيل دوره في ميدان.</p>
      : <>
        {owner && section !== "tasks" && <section className="overview-grid work-overview" aria-label="ملخص الإدارة">
          <article className="panel work-summary"><div className="panel-heading"><h2>الجهات</h2></div><strong>{customers.count ?? 0}</strong></article>
          <article className="panel work-summary"><div className="panel-heading"><h2>المشاريع</h2></div><strong>{projects.count ?? 0}</strong></article>
          <article className="panel work-summary"><div className="panel-heading"><h2>الطلبات</h2></div><strong>{orders.count ?? 0}</strong></article>
          <article className="panel work-summary"><div className="panel-heading"><h2>المستودعات</h2></div><strong>{warehouses.count ?? 0}</strong></article>
        </section>}
        {owner && <section className="work-section">
          <div className="panel-heading"><div><h2>إسناد مهمة جديدة</h2><p>أنشئ تكليفًا لعامل وحدد موعده وموقعه.</p></div></div>
          {workers.data?.length ? <form className="account-form work-card panel task-assignment-form" action={assignTask}>
            <label>عنوان المهمة<input name="title" required maxLength={150} /></label>
            <label>العامل<select name="worker" required defaultValue=""><option value="" disabled>اختر العامل</option>{workers.data.map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}</select></label>
            <label>الموعد النهائي<input name="deadline" type="date" /></label>
            <label>رابط موقع Google Maps<input name="map" type="url" maxLength={2000} dir="ltr" /></label>
            <button className="primary">إسناد المهمة</button>
          </form> : <p className="work-empty panel">أضف حساب عامل قبل إسناد المهام.</p>}
        </section>}
        <section className="work-section" aria-label="المهام">
          {owner && <div className="work-section-heading"><div><h2>أحدث المهام</h2><p>متابعة المهام المسندة للعاملين.</p></div></div>}
          <div className="cards">
          {!tasks.data?.length && <p>لا توجد مهام بعد.</p>}
          {tasks.data?.map((task) => {
            const map = task.map_url && googleMapsLink(task.map_url);
            const states: Record<string,string> = {assigned:"مسندة",accepted:"مقبولة",in_progress:"قيد التنفيذ",pending_review:"بانتظار مراجعة المالك",returned:"معادة للاستكمال",completed:"مكتملة"}; const status = states[task.status];
            return <article className="work-card panel" key={task.id}>
              <h2>{task.title}</h2><p>{status}</p>
              {owner && <p>{workers.data?.find((worker) => worker.id === task.worker_id)?.name}</p>}
              {task.deadline && <p>الموعد النهائي {task.deadline}</p>}
              {map && <a className="text-btn" href={map} target="_blank" rel="noopener noreferrer">فتح الموقع في Google Maps</a>}
              {task.instructions && <p>{task.instructions}</p>}
              {owner && task.status==="pending_review" && <form action={reviewTask}><input type="hidden" name="task" value={task.id}/><button name="decision" value="approve">اعتماد التنفيذ</button><button name="decision" value="return">إعادة للاستكمال</button></form>}
              {!owner && task.status !== "pending_review" && task.status !== "completed" && <form action={advanceTask}>
                <input name="task" type="hidden" value={task.id} />
                <input name="status" type="hidden" value={task.status} />
                <button className="primary">{task.status === "assigned" ? "قبول المهمة" : !task.order_id ? "إكمال المهمة" : task.status==="in_progress" ? "إرسال للمراجعة" : "بدء التنفيذ"}</button>
              </form>}
            </article>;
          })}
          </div>
        </section>
      </>}
  </>;
  }
}
