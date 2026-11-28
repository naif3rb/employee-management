# خريطة الموقع

```mermaid
flowchart TD
  ROOT["/"] --> AUTH["الدخول والتفعيل والاستعادة وMFA"]
  ROOT --> M["/manager"]
  ROOT --> E["/employee"]
  M --> A["العملاء والطلبات والمشاريع"]
  M --> B["المهام والتقويم والتركيبات والصيانة"]
  M --> C["المنتجات والتصنيفات والمستودعات والمخزون والعهد"]
  M --> D["الموظفون والفرق والمواقع"]
  M --> F["الإشعارات والتقارير والتدقيق والصلاحيات والإعدادات"]
  E --> G["مهامي وجدولي وعملائي"]
  E --> H["التركيبات والصيانة"]
  E --> I["عهدتي وطلبات الصرف والإرجاع والتالف"]
  E --> J["إشعاراتي وأدائي وحسابي"]
```

| النطاق | المسارات المقترحة |
|---|---|
| عام | `/login`، `/forgot-password`، `/reset-password`، `/activate`، `/mfa`، `/offline` |
| مدير، عمليات | `/manager/{customers,orders,projects,tasks,calendar,installations,maintenance}` |
| مدير، مخزون | `/manager/{products,categories,warehouses,inventory,stock-movements,stock-transfers,stock-requests,custodies,stock-counts,damaged-products}` |
| مدير، إدارة | `/manager/{employees,teams,tracking,approvals,performance,notifications,reports,audit,roles,settings}` |
| موظف | `/employee/{tasks,schedule,customers,installations,maintenance,custody,stock-requests,stock-returns,damaged-products,performance,notifications,profile,settings}` |
| مؤجل | الحضور والإجازات والاستئذان والرواتب والعمولات والمصروفات والرسائل والدعم حسب المرحلة والدور |

تستخدم صفحات التفاصيل `/{resource}/{id}` ضمن نطاق الدور. تحفظ الفلاتر العامة في URL. تتضمن لوحتا الحساب جلسات المستخدم وخروجه، ويقيد البحث النتائج بنفس صلاحيات القراءة.
