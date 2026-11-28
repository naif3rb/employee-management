# علاقات قاعدة البيانات الأولية

يعرض المخطط الكيانات المركزية. توضح وثيقة [قاعدة البيانات](DATABASE.md) الجداول المساندة والقيود.

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : has
  PROFILES ||--o| EMPLOYEES : identifies
  PROFILES ||--o{ USER_ROLES : receives
  ROLES ||--o{ USER_ROLES : assigned
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : defines
  TEAMS ||--o{ TEAM_MEMBERS : includes
  EMPLOYEES ||--o{ TEAM_MEMBERS : belongs
  CUSTOMERS ||--o{ CUSTOMER_ADDRESSES : owns
  CUSTOMERS ||--o{ PROJECTS : commissions
  CUSTOMERS ||--o{ ORDERS : places
  CUSTOMER_ADDRESSES ||--o{ ORDERS : serves
  PROJECTS o|--o{ ORDERS : groups
  PROJECTS ||--o{ PROJECT_MEMBERS : includes
  EMPLOYEES ||--o{ PROJECT_MEMBERS : joins
  ORDERS ||--o{ ORDER_ITEMS : requests
  PRODUCTS ||--o{ ORDER_ITEMS : ordered
  ORDERS ||--o{ ORDER_STATUS_HISTORY : records
  ORDERS o|--o{ TASKS : requires
  PROJECTS o|--o{ TASKS : groups
  TASKS ||--o{ APPOINTMENTS : schedules
  TASKS ||--o{ TASK_ASSIGNMENTS : assigns
  EMPLOYEES ||--o{ TASK_ASSIGNMENTS : receives
  TASKS ||--o{ TASK_STATUS_HISTORY : records
  TASKS ||--o{ INSTALLATIONS : documents
  EMPLOYEES ||--o{ INSTALLATIONS : performs
  INSTALLATIONS ||--o{ INSTALLATION_ITEMS : uses
  INSTALLATIONS ||--o{ INSTALLATION_PHOTOS : documents
  INSTALLATIONS ||--o{ CUSTOMER_CONFIRMATIONS : confirms
  PRODUCT_CATEGORIES o|--o{ PRODUCTS : classifies
  PRODUCTS ||--o{ PRODUCT_SERIALS : serializes
  WAREHOUSES o|--o{ STOCK_LOCATIONS : contains
  EMPLOYEES o|--o{ STOCK_LOCATIONS : holds
  STOCK_LOCATIONS ||--o{ STOCK_BALANCES : holds
  PRODUCTS ||--o{ STOCK_BALANCES : counted
  STOCK_LOCATIONS ||--o{ STOCK_MOVEMENTS : source
  STOCK_LOCATIONS ||--o{ STOCK_MOVEMENTS : destination
  STOCK_MOVEMENTS ||--|{ STOCK_MOVEMENT_ITEMS : contains
  PRODUCTS ||--o{ STOCK_MOVEMENT_ITEMS : moved
  PRODUCT_SERIALS o|--o{ STOCK_MOVEMENT_ITEMS : tracked
  STOCK_MOVEMENT_ITEMS ||--o| INSTALLATION_ITEMS : posts
  ORDERS ||--o{ STOCK_RESERVATIONS : reserves
  TASKS o|--o{ STOCK_RESERVATIONS : allocated
  STOCK_LOCATIONS ||--o{ STOCK_RESERVATIONS : supplies
  PRODUCTS ||--o{ STOCK_RESERVATIONS : reserved
  EMPLOYEES ||--o{ LOCATION_SESSIONS : authorizes
  LOCATION_SESSIONS ||--o{ EMPLOYEE_LOCATIONS : records
  PROFILES ||--o{ NOTIFICATIONS : receives
  PROFILES o|--o{ AUDIT_LOGS : acts
```
