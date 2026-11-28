export const orderStates = ["جديد", "مجدول", "قيد التنفيذ", "بانتظار المراجعة", "مغلق"] as const;
export type OrderState = typeof orderStates[number];
export type TaskState = "مكلّفة" | "مقبولة" | "في الطريق" | "وصل" | "قيد التنفيذ" | "مكتملة";
export type Order = {
  deadline?: string;
  mapUrl?: string;
  projectId?: string; doors?: number; locks?: number; model?: string; completedDoors?: number; reviewNote?: string;
  id: string; customer: string; service: string; employee: string; date: string;
  state: OrderState; task: TaskState; product?: string; quantity?: number;
  serial?: string; note?: string; photos?: string[];
};
export type Person = { name: string; role: string; status: string };
export const organizationTypes = ["شركة", "مؤسسة", "جهة حكومية", "جهة أخرى"] as const;
export type OrganizationType = typeof organizationTypes[number];
export type Customer = { name: string; phone: string; address: string; type?: OrganizationType; contact?: string };
export type Project = { id?: string; name: string; customer: string; progress?: number };
export type Product = { name: string; source: string; available: number; reserved: number; custody: number; damaged: number };
export type Movement = { id: string; type: string; product: string; quantity: number; date: string };
export type Request = { id: string; type: string; product: string; quantity: number; accepted: boolean; awaitingReceipt?: boolean };
export type Event = { text: string; date: string };
export type Data = {
  orders: Order[]; people: Person[]; customers: Customer[]; projects: Project[];
  products: Product[]; warehouses: string[]; movements: Movement[]; requests: Request[];
  events: Event[]; attendance: { in?: string; out?: string }; location?: { lat: number; lon: number; accuracy: number; date: string };
};
export const employee = "محمد العتيبي";
export const initialData: Data = {
  orders: [
    { id: "1048", customer: "شركة رواسي العقارية", service: "تركيب قفل ذكي", employee, date: "2026-11-28", state: "قيد التنفيذ", task: "قيد التنفيذ" },
    { id: "1047", customer: "شركة مدار", service: "تركيب نظام كاميرات", employee: "خالد المطيري", date: "2026-11-28", state: "بانتظار المراجعة", task: "مكتملة" },
    { id: "1046", customer: "مؤسسة أبعاد للتجهيزات", service: "تركيب إنتركم", employee: "فهد الدوسري", date: "2026-11-29", state: "مجدول", task: "مكلّفة" },
    { id: "1045", customer: "شركة نواة للخدمات", service: "صيانة قفل ذكي", employee: "", date: "", state: "جديد", task: "مكلّفة" },
    { id: "1044", customer: "مؤسسة أفق", service: "تركيب كاميرات مراقبة", employee, date: "2026-11-26", state: "مغلق", task: "مكتملة" },
  ],
  people: [
    { name: employee, role: "فني تركيب", status: "في مهمة" },
    { name: "خالد المطيري", role: "فني تركيب", status: "متاح" },
    { name: "فهد الدوسري", role: "فني صيانة", status: "متاح" },
  ],
  customers: [
    { name: "شركة رواسي العقارية", type: "شركة", phone: "", address: "الرياض، حي الياسمين" },
    { name: "شركة مدار", type: "شركة", phone: "", address: "الرياض، حي الملقا" },
    { name: "مؤسسة أبعاد للتجهيزات", type: "مؤسسة", phone: "", address: "الرياض، حي النرجس" },
    { name: "شركة نواة للخدمات", type: "شركة", phone: "", address: "الرياض، حي الندى" },
    { name: "مؤسسة أفق", type: "مؤسسة", phone: "", address: "الرياض، حي الصحافة" },
  ],
  projects: [
    { name: "تجهيز المقر الرئيسي", customer: "شركة مدار", progress: 60 },
    { name: "أنظمة المراقبة للفروع", customer: "مؤسسة أفق", progress: 35 },
  ],
  products: [
    { name: "قفل ذكي", source: "مستودع الرياض", available: 24, reserved: 6, custody: 5, damaged: 2 },
    { name: "كاميرا مراقبة", source: "مستودع الرياض", available: 48, reserved: 8, custody: 4, damaged: 0 },
    { name: "جهاز إنتركم", source: "مستودع الشمال", available: 12, reserved: 2, custody: 2, damaged: 0 },
  ],
  warehouses: ["مستودع الرياض", "مستودع الشمال"],
  movements: [
    { id: "sample1", type: "صرف", product: "قفل ذكي", quantity: 30, date: "2026-11-26T08:30:00+03:00" },
    { id: "sample2", type: "تركيب", product: "قفل ذكي", quantity: 18, date: "2026-11-27T10:00:00+03:00" },
    { id: "sample3", type: "إرجاع", product: "قفل ذكي", quantity: 5, date: "2026-11-27T13:00:00+03:00" },
    { id: "sample4", type: "تالف", product: "قفل ذكي", quantity: 2, date: "2026-11-27T14:30:00+03:00" },
  ],
  requests: [], events: [
    { text: "أرسل خالد المطيري طلب شركة مدار للمراجعة", date: "2026-11-28T10:42:00+03:00" },
    { text: "بدأ محمد العتيبي تركيب القفل الذكي", date: "2026-11-28T10:15:00+03:00" },
  ], attendance: {},
};

export function migrateDemoCustomers(data: Data): Data {
  const previousNames = ["أحمد الحربي", "شركة مدار", "سارة القحطاني", "عبدالله الغامدي", "مؤسسة أفق"];
  const renamed = new Map<string, string>();
  const customers = data.customers.map((customer) => {
    const sample = initialData.customers[previousNames.indexOf(customer.name)];
    if (!sample || customer.type || sample.address !== customer.address || customer.phone) return customer;
    let name = sample.name;
    let suffix = 1;
    while (data.customers.some((item) => item !== customer && item.name === name)) {
      name = sample.name + " (" + ++suffix + ")";
    }
    renamed.set(customer.name, name);
    return { ...customer, name, type: sample.type };
  });
  return {
    ...data,
    customers,
    orders: data.orders.map((item) => ({ ...item, customer: renamed.get(item.customer) ?? item.customer })),
    projects: data.projects.map((item) => ({ ...item, customer: renamed.get(item.customer) ?? item.customer })),
  };
}

export const taskSteps: TaskState[] = ["مكلّفة", "مقبولة", "في الطريق", "وصل", "قيد التنفيذ", "مكتملة"];
export function projectKey(project: Project, index: number) {
  return project.id ?? "legacy-project-" + index;
}

export function googleMapsLink(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return undefined;
    const mapsPath = url.pathname === "/maps" || url.pathname.startsWith("/maps/");
    if (url.hostname === "maps.app.goo.gl" || url.hostname === "maps.google.com" ||
      (["google.com", "www.google.com", "goo.gl"].includes(url.hostname) && mapsPath)) return url.href;
  } catch {
    return undefined;
  }
}

export function projectTotals(orders: Order[], projectId: string) {
  const linked = orders.filter((order) => order.projectId === projectId);
  const required = linked.reduce((sum, order) => sum + (order.doors ?? 0), 0);
  const completed = linked.reduce((sum, order) => sum + (order.state === "مغلق" ? order.completedDoors ?? 0 : 0), 0);
  return { count: linked.length, required, completed, percent: required ? Math.round(100 * completed / required) : 0 };
}
export const taskActions = ["قبول المهمة", "بدء التوجه", "تسجيل الوصول", "بدء التركيب", "توثيق الإنجاز"];
export const formatDate = (value: string) => value
  ? new Intl.DateTimeFormat("ar-SA", { calendar: "gregory", timeZone: "Asia/Riyadh", month: "short", day: "numeric" }).format(new Date(value))
  : "غير مجدول";

export function addEvent(data: Data, text: string): Data {
  return { ...data, events: [{ text, date: new Date().toISOString() }, ...data.events] };
}

export function approveRequest(data: Data, id: string): Data {
  const request = data.requests.find((item) => item.id === id && !item.accepted);
  if (!request) return data;
  const product = data.products.find((item) => item.name === request.product);
  const isIssue = request.type === "صرف";
  const isReturn = request.type === "إرجاع";
  if (product) {
    if ((isIssue ? product.available - product.reserved : product.custody) < request.quantity) {
      throw new Error("الكمية المتاحة لا تكفي لإتمام العملية.");
    }
  }
  if (isIssue) {
    if (!product || !Number.isSafeInteger(request.quantity) || request.quantity < 1) throw new Error("بيانات طلب الصرف غير صالحة.");
    return addEvent({
      ...data,
      products: data.products.map((item) => item === product ? { ...item, reserved: item.reserved + request.quantity } : item),
      requests: data.requests.map((item) => item.id === id ? { ...item, accepted: true, awaitingReceipt: true } : item),
    }, "اعتمد المالك الصرف وحجز الكمية للعامل");
  }
  const products = data.products.map((item) => item.name === product?.name ? {
    ...item,
    available: item.available + (isReturn ? request.quantity : 0),
    custody: item.custody - request.quantity,
    damaged: item.damaged + (request.type === "تالف" ? request.quantity : 0),
  } : item);
  const movements = product ? [{ id, type: request.type, product: product.name, quantity: request.quantity, date: new Date().toISOString() }, ...data.movements] : data.movements;
  return addEvent({ ...data, products, movements, requests: data.requests.map((item) => item.id === id ? { ...item, accepted: true } : item) }, "تم اعتماد طلب " + request.type);
}

export function receiveIssue(data: Data, id: string): Data {
  const request = data.requests.find((item) => item.id === id && item.accepted && item.awaitingReceipt && item.type === "صرف");
  if (!request) return data;
  const product = data.products.find((item) => item.name === request.product);
  if (!product || Math.min(product.reserved, product.available) < request.quantity) throw new Error("تعذر مطابقة الرصيد المحجوز.");
  const quantity = request.quantity;
  return addEvent({
    ...data,
    products: data.products.map((item) => item === product ? { ...item, reserved: item.reserved - quantity, available: item.available - quantity, custody: item.custody + quantity } : item),
    requests: data.requests.map((item) => item.id === id ? { ...item, awaitingReceipt: false } : item),
    movements: [{ id, type: "صرف", quantity, product: product.name, date: new Date().toISOString() }, ...data.movements],
  }, "أكد العامل استلام " + product.name);
}

export function closeOrder(data: Data, id: string): Data {
  const order = data.orders.find((item) => item.id === id);
  if (!order || order.state !== "بانتظار المراجعة") return data;
  if (order.doors && order.completedDoors !== order.doors) throw new Error("عدد الأبواب المنجزة غير مكتمل. أعد المهمة للعامل مع توضيح المطلوب.");
  const quantity = order.quantity ?? 0;
  const product = data.products.find((item) => item.name === order.product);
  if (quantity && (!product || quantity > product.custody)) throw new Error("الكمية المركبة تتجاوز العهدة المتاحة.");
  if (order.serial && data.orders.some((item) => item.id !== id && item.state === "مغلق" && item.product === order.product && item.serial === order.serial)) {
    throw new Error("هذا الرقم التسلسلي مسجل في طلب مغلق.");
  }
  return addEvent({
    ...data,
    orders: data.orders.map((item) => item.id === id ? { ...item, state: "مغلق" } : item),
    products: data.products.map((item) => item === product ? { ...item, custody: item.custody - quantity } : item),
    movements: product && quantity ? [{ id, type: "تركيب", product: product.name, quantity, date: new Date().toISOString() }, ...data.movements] : data.movements,
  }, "اعتماد وإغلاق الطلب #" + id);
}
