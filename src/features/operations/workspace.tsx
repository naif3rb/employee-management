"use client";

import {
  Activity, Archive, Bell, Boxes, BriefcaseBusiness, CalendarDays, Check, ChevronDown,
  ChevronLeft, ClipboardList, Clock3, Download, HardHat, LayoutGrid, LogOut, MapPin, Menu,
  Package, Plus, Search, Truck, Users, Warehouse, X,
} from "lucide-react";
import { Fragment, useSyncExternalStore, useState, type FormEvent, type ReactNode } from "react";
import { clearDemoRole, setDemoRole } from "@/features/auth/access";
import {
  addEvent, approveRequest, closeOrder, employee, formatDate, initialData, migrateDemoCustomers, orderStates, organizationTypes,
  taskActions, taskSteps, type Data, type Order,
} from "./model";

const groups = [
  { label: "مساحة العمل", items: [
    { id: "home", label: "نظرة عامة", icon: LayoutGrid },
    { id: "orders", label: "الطلبات", icon: ClipboardList },
    { id: "tasks", label: "المهام الميدانية", icon: HardHat },
    { id: "schedule", label: "جدول المواعيد", icon: CalendarDays },
    { id: "projects", label: "المشاريع", icon: BriefcaseBusiness },
  ] },
  { label: "إدارة الموارد", items: [
    { id: "customers", label: "الجهات العميلة", icon: BriefcaseBusiness },
    { id: "people", label: "الموظفون", icon: Users },
    { id: "warehouses", label: "المستودعات", icon: Warehouse },
    { id: "inventory", label: "المخزون والعهد", icon: Boxes },
    { id: "requests", label: "الطلبات الإدارية", icon: Archive },
  ] },
  { label: "المتابعة", items: [
    { id: "tracking", label: "المتابعة الميدانية", icon: MapPin },
    { id: "attendance", label: "الحضور والانصراف", icon: Clock3 },
    { id: "reports", label: "التقارير", icon: Activity },
    { id: "events", label: "الإشعارات", icon: Bell },
  ] },
];
const fieldTabs = ["home", "tasks", "schedule", "inventory", "requests", "tracking", "attendance", "events"];
const key = "field-operations-demo-v1";
let savedSnapshot: string | null | undefined;
let savedData = initialData;
function snapshot() {
  try {
    const value = localStorage.getItem(key);
    if (value !== savedSnapshot) {
      savedData = value ? migrateDemoCustomers(JSON.parse(value) as Data) : initialData;
      savedSnapshot = value;
    }
  } catch { return initialData; }
  return savedData;
}
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("operations-update", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("operations-update", listener);
  };
}

type Modal = "order" | "customer" | "person" | "warehouse" | "product" | "project" | "request" | "finish";
const modalTitles: Record<Modal, string> = {
  order: "طلب جديد", customer: "إضافة جهة عميلة", person: "إضافة موظف", warehouse: "إضافة مستودع",
  product: "إضافة منتج", project: "إضافة مشروع", request: "إرسال طلب", finish: "توثيق الإنجاز",
};
const createActions: Record<string, Modal> = {
  orders: "order", customers: "customer", people: "person", warehouses: "warehouse",
  inventory: "product", projects: "project",
};

function Badge({ value }: { value: string }) {
  const tone = ["مغلق", "مكتملة", "متاح", "معتمد"].includes(value) ? "green"
    : ["قيد التنفيذ", "في مهمة", "وصل"].includes(value) ? "blue"
    : ["بانتظار المراجعة", "قيد المراجعة"].includes(value) ? "amber" : "slate";
  return <span className={"status " + tone}><i />{value}</span>;
}
function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return <div className="table-scroll"><table><thead><tr>{head.map((item) => <th key={item}>{item}</th>)}</tr></thead>
    <tbody>{rows.map((row, idx) => <tr key={idx}>{row.map((item, col) => <td key={col}>{item}</td>)}</tr>)}</tbody></table>
    {!rows.length && <p className="empty">لا توجد سجلات مطابقة.</p>}
  </div>;
}

export default function Workspace({ initialManager }: { initialManager: boolean }) {
  const data = useSyncExternalStore(subscribe, snapshot, () => initialData);
  const [section, setSection] = useState("home");
  const manager = initialManager;
  const [drawer, setDrawer] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [modal, setModal] = useState<Modal | null>(null);
  const [selected, setSelected] = useState<Order>();
  const [message, setMessage] = useState("");
  const visibleOrders = manager ? data.orders : data.orders.filter((order) => order.employee === employee);
  const filtered = visibleOrders.filter((order) => (!filter || order.state === filter) &&
    [order.customer, order.id, order.service, order.employee].some((entry) => entry.includes(query.trim())));
  const title = groups.flatMap((group) => group.items).find((item) => item.id === section)?.label;
  const approved = visibleOrders.filter((order) => order.state === "مغلق").length;
  const working = visibleOrders.filter((order) => order.state === "قيد التنفيذ").length;
  const scheduled = visibleOrders.filter((order) => order.state === "مجدول").length;
  const waiting = visibleOrders.filter((order) => order.state === "بانتظار المراجعة").length;
  const searchResults = query.trim() ? filtered.slice(0, 5) : [];

  function navigate(id: string) {
    setSection(id); setQuery(""); setFilter(""); setDrawer(false); setMessage("");
  }
  function mutate(operation: (current: Data) => Data, success: string) {
    try {
      localStorage.setItem(key, JSON.stringify(operation(snapshot())));
      window.dispatchEvent(new Event("operations-update"));
      setMessage(success);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر حفظ التغيير.");
      return false;
    }
  }
  function advance(order: Order) {
    const step = taskSteps.indexOf(order.task);
    if (step === 4) {
      setSelected(order); setModal("finish"); return;
    }
    const next = taskSteps[step + 1];
    if (!next) return;
    mutate((current) => addEvent({ ...current, orders: current.orders.map((item) => item.id === order.id ? {
      ...item, task: next, state: next === "قيد التنفيذ" ? "قيد التنفيذ" : item.state,
    } : item) }, "تحديث المهمة #" + order.id + " · " + next), "تم تحديث المهمة.");
  }
  function track() {
    if (!navigator.geolocation) { setMessage("المتصفح لا يدعم تسجيل الموقع."); return; }
    if (!data.attendance.in || data.attendance.out) { setMessage("سجّل الحضور أولًا لالتقاط موقع العمل."); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      mutate((current) => {
        if (!current.attendance.in || current.attendance.out) throw new Error("انتهت جلسة العمل.");
        return { ...current, location: { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy, date: new Date().toISOString() } };
      }, "تم تسجيل موقع العمل.");
    }, () => setMessage("تعذّر تسجيل الموقع. تحقق من إذن الموقع."), { timeout: 8000 });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const name = read("name");
    const id = crypto.randomUUID();
    let photos: string[] = [];
    if (modal === "finish") {
      const files = ["before", "after"].map((label) => form.get(label)).filter((value): value is File => value instanceof File && value.size > 0);
      if (files.some((file) => file.size > 600_000 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
        setMessage("اختر صور JPEG أو PNG أو WebP بحجم لا يتجاوز 600 كيلوبايت للصورة."); return;
      }
      try {
        photos = await Promise.all(files.map((file) => new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        })));
      } catch { setMessage("تعذّرت قراءة صور التركيب."); return; }
    }
    const done = mutate((current) => {
      if (["customer", "person", "warehouse", "product", "project"].includes(modal ?? "") && !name) throw new Error("أدخل اسمًا صالحًا.");
      switch (modal) {
        case "order": {
          const number = String(Math.max(1048, ...current.orders.map((item) => Number(item.id))) + 1);
          const date = read("date");
          const assignee = read("employee");
          if (Boolean(assignee) !== Boolean(date)) throw new Error("أدخل الموعد والموظف معًا للجدولة.");
          return addEvent({ ...current, orders: [{
            id: number, customer: read("customer"), service: read("service"), employee: assignee, date,
            state: date && assignee ? "مجدول" : "جديد", task: "مكلّفة",
          }, ...current.orders] }, "تم إنشاء الطلب #" + number);
        }
        case "customer": {
          const type = organizationTypes.find((option) => option === read("organizationType"));
          if (!type) throw new Error("اختر نوع الجهة.");
          if (current.customers.some((item) => item.name === name)) throw new Error("اسم الجهة مسجل مسبقًا.");
          return { ...current, customers: [...current.customers, { name, type, contact: read("contact"), phone: read("phone"), address: read("address") }] };
        }
        case "person":
          if (current.people.some((item) => item.name === name)) throw new Error("اسم الموظف مسجل مسبقًا.");
          return { ...current, people: [...current.people, { name, role: read("role"), status: "متاح" }] };
        case "warehouse":
          if (current.warehouses.includes(name)) throw new Error("اسم المستودع مسجل مسبقًا.");
          return { ...current, warehouses: [...current.warehouses, name] };
        case "product":
          if (current.products.some((item) => item.name === name)) throw new Error("اسم المنتج مسجل مسبقًا.");
          return { ...current, products: [...current.products, { name, source: read("source"), available: Number(read("quantity")), reserved: 0, custody: 0, damaged: 0 }] };
        case "project":
          return { ...current, projects: [...current.projects, { name, customer: read("customer"), progress: Number(read("quantity")) }] };
        case "request": {
          const type = read("type");
          const needsProduct = ["صرف", "إرجاع", "تالف", "مفقود"].includes(type);
          const product = needsProduct ? read("product") : "";
          const quantity = needsProduct ? Number(read("quantity")) : 0;
          if (needsProduct && (!current.products.some((item) => item.name === product) || !Number.isSafeInteger(quantity) || quantity < 1)) {
            throw new Error("اختر منتجًا وحدد كمية صحيحة.");
          }
          return addEvent({ ...current, requests: [{ id, type, quantity, product, accepted: false }, ...current.requests] }, "طلب جديد · " + type);
        }
        case "finish": {
          const product = current.products.find((item) => item.name === read("product"));
          if (!product || product.custody < Number(read("quantity"))) throw new Error("الكمية المركبة تتجاوز العهدة.");
          return addEvent({ ...current, orders: current.orders.map((item) => item.id === selected?.id && item.task === "قيد التنفيذ" ? {
            ...item, task: "مكتملة", state: "بانتظار المراجعة", product: product.name,
            quantity: Number(read("quantity")), serial: read("serial"), note: read("note"), photos,
          } : item) }, "رفع إنجاز الطلب #" + selected?.id + " للمراجعة");
        }
        default: return current;
      }
    }, "تم حفظ البيانات.");
    if (done) { setModal(null); setSelected(undefined); }
  }

  function download() {
    const rows = [["الطلب", "الجهة العميلة", "الخدمة", "الموظف", "الموعد", "الحالة"], ...visibleOrders.map((item) => [item.id, item.customer, item.service, item.employee, item.date, item.state])];
    const csv = rows.map((row) => row.map((part) => '"' + part.replace(/^[=+@\-\t\r\n]/, "'$&").replaceAll('"', '""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "operations.csv"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const totals = [
    { title: manager ? "إجمالي الطلبات" : "مهامي", value: visibleOrders.length, sub: manager ? "الطلبات المسجلة" : "ضمن تكليفاتي", icon: ClipboardList, color: "indigo" },
    { title: "قيد التنفيذ", value: working, sub: "أعمال ميدانية جارية", icon: Truck, color: "blue" },
    { title: "بانتظار المراجعة", value: waiting, sub: "جاهزة لمراجعة الإنجاز", icon: Clock3, color: "amber" },
    { title: "طلبات مغلقة", value: approved, sub: "تم اعتماد الإنجاز", icon: Check, color: "green" },
  ];
  function orderTable(items: Order[]) {
    return <Table head={["رقم الطلب", "الجهة والخدمة", "الموظف", "الموعد", "الحالة", "الإجراء"]} rows={items.map((order) => [
      <span key="id" className="ref" dir="ltr">#{order.id}</span>,
      <Fragment key="customer"><strong>{order.customer}</strong><small>{order.service}</small></Fragment>,
      order.employee || "غير مسند", formatDate(order.date), <Badge key="state" value={order.state} />,
      <button key="details" className="text-btn" onClick={() => { setSelected(order); setQuery(""); }}>التفاصيل <ChevronLeft size={15} /></button>,
    ])} />;
  }
  function summary() {
    return <><div className="metrics">{totals.map(({ title, value, sub, icon: Icon, color }) => <article className="metric" key={title}>
      <div className={"metric-icon " + color}><Icon size={21} /></div>
      <p>{title}</p><strong>{value.toLocaleString("ar-SA")}</strong><small>{sub}</small>
    </article>)}</div>
    <div className="overview-grid">
      <section className="panel"><div className="panel-heading"><div><h2>{manager ? "أحدث الطلبات" : "أحدث التكليفات"}</h2><p>حالة الأعمال ومواعيد التنفيذ</p></div>
        <button className="text-btn" onClick={() => navigate(manager ? "orders" : "tasks")}>عرض الكل <ChevronLeft size={16} /></button></div>
        {orderTable(filtered.slice(0, 5))}
      </section>
      <section className="panel"><div className="panel-heading"><div><h2>سير العمليات</h2><p>توزيع الطلبات حسب الحالة</p></div><Activity size={19} /></div>
        <div className="progress-list">{[["جديدة", visibleOrders.length - scheduled - working - waiting - approved], ["مجدولة", scheduled], ["قيد التنفيذ", working], ["مراجعة الإنجاز", waiting], ["مغلقة", approved]].map(([label, value], index) =>
          <div key={label}><div className="progress-label"><span>{label}</span><strong>{value}</strong></div>
            <progress className={"progress p" + index} aria-label={String(label)} value={Number(value)} max={Math.max(1, visibleOrders.length)} /></div>)}</div>
      </section>
    </div></>;
  }

  function content() {
    switch (section) {
      case "home": return summary();
      case "orders": return <section className="panel"><div className="panel-heading"><h2>سجل الطلبات</h2><select aria-label="حالة الطلب" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">كل الحالات</option>{orderStates.map((state) => <option key={state}>{state}</option>)}</select></div>{orderTable(filtered)}</section>;
      case "tasks":
      case "schedule": return <div className="cards">{filtered.filter((item) => item.employee && (section !== "schedule" || item.date)).sort((a,b) => section === "schedule" ? a.date.localeCompare(b.date) : 0).map((item) =>
        <article className="panel work-card" key={item.id}><div className="spread"><Badge value={item.task} /><span className="ref" dir="ltr">#{item.id}</span></div>
          <h2>{item.service}</h2><p>{item.customer} · {item.employee}</p><p><CalendarDays size={16} /> {formatDate(item.date)}</p>
          <button className="text-btn" onClick={() => setSelected(item)}>عرض المهمة <ChevronLeft size={16} /></button></article>)}</div>;
      case "customers": return <section className="panel"><Table head={["اسم الجهة", "نوع الجهة", "مسؤول التواصل", "هاتف العمل", "العنوان"]} rows={data.customers.map((item) => [item.name, item.type ?? "غير محدد", item.contact || "—", item.phone || "—", item.address])} /></section>;
      case "people": return <section className="panel"><Table head={["الموظف", "الدور التشغيلي", "الحالة"]} rows={data.people.map((item) => [item.name, item.role, <Badge key="availability" value={data.orders.some((order) => order.employee === item.name && order.state === "قيد التنفيذ") ? "في مهمة" : "متاح"} />])} /></section>;
      case "projects": return <div className="cards">{data.projects.map((item, index) => <article key={item.name + index} className="panel work-card"><BriefcaseBusiness size={24} /><h2>{item.name}</h2><p>{item.customer}</p><progress className="progress" aria-label="نسبة الإنجاز" value={item.progress} max={100} /><strong>{item.progress}%</strong></article>)}</div>;
      case "warehouses": return <div className="cards">{data.warehouses.map((item) => <article key={item} className="panel work-card"><Warehouse size={24} /><h2>{item}</h2><p>{data.products.filter((product) => product.source === item).length} أصناف مسجلة</p><button className="text-btn" onClick={() => navigate("inventory")}>عرض المخزون <ChevronLeft size={16} /></button></article>)}</div>;
      case "inventory": return <div className="stack"><section className="panel"><div className="panel-heading"><h2>{manager ? "أرصدة المنتجات" : "عهدتي"}</h2>{!manager && <button className="primary" onClick={() => setModal("request")}><Plus size={17}/> طلب حركة</button>}</div>
        <Table head={manager ? ["المنتج", "المستودع المصدر", "متاح", "محجوز", "عهدة سليمة", "تالف"] : ["المنتج", "المستودع المصدر", "عهدة سليمة", "تالف"]} rows={data.products.map((item) => [item.name, item.source, ...(manager ? [item.available - item.reserved, item.reserved] : []), item.custody, item.damaged])} /></section>
        <section className="panel"><div className="panel-heading"><h2>سجل الحركات</h2></div><Table head={["الحركة", "المنتج", "الكمية", "التاريخ"]} rows={data.movements.map((item) => [item.type, item.product, item.quantity, formatDate(item.date)])} /></section></div>;
      case "requests": return <section className="panel"><div className="panel-heading"><h2>طلبات المخزون والإجازات والاستئذان</h2>{!manager && <button className="primary" onClick={() => setModal("request")}><Plus size={17} /> طلب جديد</button>}</div><Table head={["النوع", "المنتج", "الكمية", "الحالة", "الإجراء"]} rows={data.requests.map((item) => [item.type, item.product || "—", item.quantity || "—", <Badge key="approval" value={item.accepted ? "معتمد" : "قيد المراجعة"} />, manager && !item.accepted ? <button key="approve" className="text-btn" onClick={() => mutate((current) => approveRequest(current, item.id), "تم اعتماد الطلب.")}>اعتماد</button> : "—"])} /></section>;
      case "tracking": return <section className="panel work-card"><MapPin size={28}/><h2>آخر موقع عمل مسجل</h2><p>{employee}</p>{data.location ? <><p>{formatDate(data.location.date)} · دقة {Math.round(data.location.accuracy)} متر</p><p dir="ltr">{data.location.lat.toFixed(5)}, {data.location.lon.toFixed(5)}</p></> : <p>لم تسجل نقطة عمل بعد.</p>}{!manager && <button className="primary" onClick={track}><MapPin size={17}/> تسجيل الموقع الآن</button>}</section>;
      case "attendance": return <section className="panel work-card"><Clock3 size={28}/><h2>دوام {employee}</h2><p>{data.attendance.in ? "الحضور: " + new Date(data.attendance.in).toLocaleTimeString("ar-SA", { timeZone: "Asia/Riyadh" }) : "لم يسجل الحضور."}</p><p>{data.attendance.out ? "الانصراف: " + new Date(data.attendance.out).toLocaleTimeString("ar-SA", { timeZone: "Asia/Riyadh" }) : "لم يسجل الانصراف."}</p>
        {!manager && <button className="primary" onClick={() => mutate((current) => ({ ...current, attendance: current.attendance.in && !current.attendance.out ? { ...current.attendance, out: new Date().toISOString() } : { in: new Date().toISOString() } }), "تم تسجيل الدوام.")}>{data.attendance.in && !data.attendance.out ? "تسجيل الانصراف" : "تسجيل الحضور"}</button>}</section>;
      case "reports": return <><div className="panel panel-heading"><div><h2>تقرير العمليات</h2><p>تصدير سجل الطلبات إلى CSV</p></div><button className="primary" onClick={download}><Download size={18}/> تصدير التقرير</button></div>{summary()}</>;
      case "events": return <section className="panel"><div className="panel-heading"><h2>آخر التحديثات</h2></div><Table head={["التحديث", "التاريخ"]} rows={data.events.map((item) => [item.text, formatDate(item.date)])} /></section>;
    }
  }

  function options(label: string, name: string, values: readonly string[], required = true) {
    return <label>{label}<select name={name} required={required} defaultValue=""><option value="">اختر</option>{values.map((item) => <option key={item}>{item}</option>)}</select></label>;
  }

  return <div className="shell">
    {drawer && <button className="drawer-mask" aria-label="إغلاق القائمة" onClick={() => setDrawer(false)} />}
    <aside className={"sidebar" + (drawer ? " sidebar-open" : "")}>
      <div className="brand"><div className="brand-icon"><Boxes size={26}/></div><div><strong>ميدان</strong><small>إدارة العمليات الميدانية</small></div></div>
      <div className="workspace-tag"><div className="workspace-avatar"><Warehouse size={19} /></div><div><strong>مساحة العمليات</strong><small>بيانات تجريبية</small></div></div>
      <nav aria-label="التنقل الرئيسي">{groups.map((group) => {
        const items = group.items.filter((item) => manager || fieldTabs.includes(item.id));
        return items.length > 0 && <div className="nav-group" key={group.label}><p>{group.label}</p>{items.map(({ id, label, icon: Icon }) =>
          <button key={id} aria-current={section === id ? "page" : undefined} onClick={() => navigate(id)}><Icon size={18}/>{label}</button>)}</div>;
      })}</nav>
      <button className="profile" onClick={() => { setDemoRole(manager ? "employee" : "manager"); navigate("home"); }} title="تبديل الدور التجريبي"><span>{manager ? "إ" : "م"}</span><div><strong>{manager ? "حساب الإدارة" : employee}</strong><small>{manager ? "التحويل إلى واجهة الموظف" : "التحويل إلى واجهة الإدارة"}</small></div><ChevronDown size={16}/></button>
      <button className="sidebar-logout" onClick={clearDemoRole}><LogOut size={17} /> تسجيل الخروج</button>
    </aside>
    <div className="main-shell">
      <header className="topbar">
        <button className="icon-button mobile-menu" aria-label="فتح القائمة" onClick={() => setDrawer(true)}><Menu size={22}/></button>
        <div className="crumb"><span>العمليات</span><ChevronLeft size={14}/><strong>{title}</strong></div>
        <div className="top-actions">
          <div className="search-box"><Search size={18}/><input value={query} placeholder="ابحث عن طلب أو جهة" aria-label="بحث عن طلب أو جهة" onChange={(event) => setQuery(event.target.value)}/>
            {query.trim() && <div className="search-results">{searchResults.length ? searchResults.map((item) => <button key={item.id} onClick={() => {setSelected(item);setQuery("");}}>{item.customer} <span dir="ltr">#{item.id}</span></button>) : <p>لا توجد نتائج</p>}</div>}
          </div>
          <button className="icon-button notification" aria-label="الإشعارات" onClick={() => navigate("events")}><Bell size={21}/></button>
        </div>
      </header>
      <main className="content">
        <div className="page-heading"><div><p className="kicker">{manager ? "لوحة الإدارة" : "لوحة الموظف"}</p><h1>{section === "home" ? manager ? "نظرة عامة على العمليات" : "عملي الميداني" : title}</h1><p>{section === "home" ? "تابع الطلبات والمهام الميدانية من مكان واحد." : "مساحة العمل التجريبية"}</p></div>
          {manager && (section === "home" || createActions[section]) && <button className="primary" onClick={() => setModal(section === "home" ? "order" : createActions[section])}><Plus size={20}/>{modalTitles[section === "home" ? "order" : createActions[section]]}</button>}
        </div>
        {content()}
      </main>
    </div>
    {!manager && <nav className="mobile-tabs" aria-label="اختصارات الموظف">{[{ id: "home", label: "الرئيسية", Icon: LayoutGrid }, { id: "tasks", label: "مهامي", Icon: HardHat }, { id: "inventory", label: "العهدة", Icon: Package }, { id: "events", label: "الإشعارات", Icon: Bell }].map(({ id, label, Icon }) => <button key={id} onClick={() => navigate(id)} aria-current={section === id ? "page" : undefined}><Icon size={19}/>{label}</button>)}</nav>}
    {message && <div className="toast" role="status">{message}<button aria-label="إغلاق الرسالة" onClick={() => setMessage("")}><X size={17}/></button></div>}
    {(modal || selected) && <div className="overlay" onClick={() => {setModal(null);setSelected(undefined);}}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={(event) => event.stopPropagation()}>
      <div className="spread"><h2 id="dialog-title">{modal ? modalTitles[modal] : "الطلب #" + selected?.id}</h2><button className="icon-button" aria-label="إغلاق" onClick={() => {setModal(null);setSelected(undefined);}}><X size={21}/></button></div>
      {modal ? <form onSubmit={submit}>
        {["customer", "person", "warehouse", "product", "project"].includes(modal) && <label>{modal === "customer" ? "اسم الشركة أو الجهة" : "الاسم"}<input name="name" required maxLength={100}/></label>}
        {(modal === "order" || modal === "project") && options("الجهة العميلة", "customer", data.customers.map((item) => item.name))}
        {modal === "order" && <><label>الخدمة<input name="service" required maxLength={100}/></label>{options("الموظف", "employee", data.people.map((item) => item.name), false)}<label>الموعد<input name="date" type="date"/></label></>}
        {modal === "customer" && <>{options("نوع الجهة", "organizationType", organizationTypes)}<label>مسؤول التواصل (اختياري)<input name="contact" maxLength={100}/></label><label>هاتف العمل<input type="tel" name="phone" maxLength={24}/></label><label>عنوان الجهة<input name="address" required maxLength={150}/></label></>}
        {modal === "person" && <label>المسمى الوظيفي<input name="role" required maxLength={80}/></label>}
        {modal === "product" && <>{options("المستودع", "source", data.warehouses)}<label>رصيد افتتاحي<input type="number" min="0" name="quantity" required/></label></>}
        {modal === "project" && <label>نسبة الإنجاز<input type="number" min="0" max="100" defaultValue="0" name="quantity" required/></label>}
        {modal === "request" && <>{options("نوع الطلب", "type", ["صرف", "إرجاع", "تالف", "مفقود", "إجازة", "استئذان"])}{options("المنتج لطلبات المخزون", "product", data.products.map((item) => item.name), false)}<label>كمية طلب المخزون<input type="number" min="1" name="quantity"/></label></>}
        {modal === "finish" && <>{options("المنتج", "product", data.products.map((item) => item.name))}<label>الكمية المركبة<input name="quantity" type="number" min="1" required/></label><label>الرقم التسلسلي<input name="serial" maxLength={80}/></label><label>صورة قبل التركيب<input name="before" type="file" accept="image/png,image/jpeg,image/webp" capture="environment"/></label><label>صورة بعد التركيب<input name="after" type="file" accept="image/png,image/jpeg,image/webp" capture="environment"/></label><label>ملاحظات الإنجاز<textarea name="note" maxLength={600}/></label></>}
        <button className="primary" type="submit"><Check size={18}/> حفظ</button>
      </form> : selected && (() => {
        const order = visibleOrders.find((item) => item.id === selected.id);
        if (!order) return null;
        return <div className="detail"><Badge value={order.state}/><h3>{order.service}</h3><p>{order.customer} · {data.customers.find((item) => item.name === order.customer)?.address}</p>
          <p>{order.employee || "غير مسند"} · {formatDate(order.date)}</p><p>حالة المهمة: {order.task}</p>
          {order.product && <p>{order.product} × {order.quantity}{order.serial ? " · " + order.serial : ""}</p>}{order.note && <p>{order.note}</p>}
          {order.photos?.map((photo, index) => <a key={index} href={photo} download={"installation-" + (index + 1)}>تنزيل صورة التركيب {index + 1}</a>)}
          {manager && order.state === "جديد" && <form onSubmit={(event) => {
            event.preventDefault(); const values = new FormData(event.currentTarget);
            mutate((current) => addEvent({ ...current, orders: current.orders.map((item) => item.id === order.id && item.state === "جديد" ? { ...item, state: "مجدول", employee: String(values.get("employee")), date: String(values.get("date")) } : item) }, "تمت جدولة الطلب #" + order.id), "تمت جدولة الطلب.");
          }}>{options("الموظف", "employee", data.people.map((item) => item.name))}<label>الموعد<input type="date" name="date" required/></label><button className="primary">جدولة الطلب</button></form>}
          {manager && order.state === "بانتظار المراجعة" && <button className="primary" onClick={() => mutate((current) => closeOrder(current, order.id), "تم إغلاق الطلب وتسوية العهدة.")}><Check size={18}/> اعتماد وإغلاق</button>}
          {!manager && order.task !== "مكتملة" && <button className="primary" onClick={() => advance(order)}>{taskActions[taskSteps.indexOf(order.task)]}</button>}
        </div>;
      })()}
    </section></div>}
  </div>;
}
