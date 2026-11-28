# بنية النظام

```mermaid
flowchart LR
  WEB["Next.js PWA RTL/LTR"] --> API["Route Handlers /api/v1"]
  MOBILE["Expo مستقبلًا"] --> API
  WEB --> SW["Service Worker / IndexedDB"]
  API --> ACCESS["مصادقة وتحقق صلاحيات"]
  ACCESS --> SVC["خدمات النطاق"]
  SVC --> REPO["مستودعات البيانات"]
  REPO --> DB["Supabase PostgreSQL / RLS / RPC"]
  ACCESS --> AUTH["Supabase Auth"]
  SVC --> FILES["Supabase Storage خاص"]
  DB --> EVENTS["إشعارات دائمة / Outbox"]
  EVENTS --> LIVE["Supabase Realtime"]
  EVENTS --> PUSH["Web Push"]
  LIVE --> WEB
  PUSH --> SW
  WEB --> MAP["Leaflet / مزود الخرائط"]
```

Render يستضيف Next.js في خدمة Node.js واحدة. الوحدات هي الهوية، CRM، العمليات، المخزون، المواقع، والإشعارات والتقارير. الواجهة تستخدم App Router وReact وTypeScript. الواجهات التفاعلية تستخدم TanStack Query بذاكرة منفصلة لكل جلسة. React Hook Form وZod يتحققان من المدخلات، والخادم يعيد التحقق قبل تشغيل الخدمة. تحفظ الخدمات الانتقالات والصلاحيات، وتستخدم المستودعات جلسة المستخدم لتمرير سياق RLS. كل عملية مخزون مركبة تنفذ عبر معاملة PostgreSQL واحدة.

Route Handlers تترجم HTTP إلى أوامر واستعلامات، وتستخدم صفحات Server Components نفس الخدمات عند العرض الخادمي. يعتمد عملاء الويب والجوال على نفس عقد REST وأحداث النطاق وقاعدة البيانات. التكاملات عبر واجهات محددة لتوقيع الملفات، والتحقق من الهوية، وإرسال الإشعارات. تعاد قراءة البيانات الرسمية بعد حدث Realtime. تسجل الإشعارات داخل المعاملة ويعالج Push لاحقًا بمحاولات مستقلة ومدة احتفاظ محددة. تعتمد آلية تشغيل المرسل في [القرارات](DECISIONS.md).

`src/app` للمسارات، `src/components` للمكونات المشتركة، `src/features` للواجهات حسب المجال، `src/server/{services,repositories,authorization,validators}` للخادم عند الحاجة، `src/lib` للتكاملات المشتركة، `src/locales` للترجمة، `public` للأيقونات وملفات PWA، `supabase/migrations` للمخطط، و`tests` للاختبارات. تضاف المجلدات عند وجود محتوى فعلي.

| التقنية | نقطة التحقق |
|---|---|
| Next.js وReact وNode وTailwind وshadcn/ui | تثبيت إصدارات متوافقة في المرحلة 02، واختبار SSR والمكونات واتجاه RTL |
| Leaflet وRecharts | تحميل الخريطة والمخططات تفاعليًا على العميل واختبار الأحجام والإتاحة، والتحقق من ترخيص البلاطات وحدود الخدمة |
| Supabase | اختبار مصفوفة RLS عبر الأدوار وRealtime وStorage مع مستخدمين مختلفين |
| PWA | تفاوت دعم Background Sync وPush والكاميرا، مع بدائل في التطبيق |
| Render وخدمات الطرف الثالث | اختبار زمن الاستيقاظ والاتصال وإمكانات الخطة والنسخ الاحتياطي قبل تشغيل الإنتاج |

[دليل Next.js PWA](https://nextjs.org/docs/app/guides/progressive-web-apps) · [Render Web Services](https://render.com/docs/web-services)
