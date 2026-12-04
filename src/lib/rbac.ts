export type RoleCode =
  | "SUPER_ADMIN"
  | "COLLECTION_AGENCY"
  | "RECYCLING_COMPANY"
  | "ENVIRONMENTAL_ORG"
  | "CUSTOMER"
  | "VOLUNTEER";

export type ModuleId =
  | "overview"
  | "waste-collection"
  | "trucks"
  | "inventory"
  | "sorting"
  | "shredding"
  | "cleaning"
  | "production"
  | "products"
  | "customers"
  | "requests"
  | "partners"
  | "finance"
  | "environmental"
  | "events"
  | "employees"
  | "reports"
  | "notifications"
  | "settings";

export interface NavItem {
  id: ModuleId;
  label: string;
  href: string;
  section: "core" | "operations" | "commercial" | "impact" | "system";
}

export const SIDEBAR_MODULES: NavItem[] = [
  { id: "overview", label: "Overview", href: "/dashboard", section: "core" },
  { id: "waste-collection", label: "Waste Collection", href: "/dashboard/waste-collection", section: "core" },
  { id: "trucks", label: "Truck Management", href: "/dashboard/trucks", section: "core" },
  { id: "inventory", label: "Inventory", href: "/dashboard/inventory", section: "operations" },
  { id: "sorting", label: "Sorting", href: "/dashboard/sorting", section: "operations" },
  { id: "shredding", label: "Shredding", href: "/dashboard/shredding", section: "operations" },
  { id: "cleaning", label: "Cleaning", href: "/dashboard/cleaning", section: "operations" },
  { id: "production", label: "Production", href: "/dashboard/production", section: "operations" },
  { id: "products", label: "Product Management", href: "/dashboard/products", section: "commercial" },
  { id: "requests", label: "Requests", href: "/dashboard/requests", section: "core" },
  { id: "customers", label: "Customers", href: "/dashboard/customers", section: "commercial" },
  { id: "partners", label: "Partners", href: "/dashboard/partners", section: "commercial" },
  { id: "finance", label: "Finance", href: "/dashboard/finance", section: "commercial" },
  { id: "environmental", label: "Environmental Impact", href: "/dashboard/environmental", section: "impact" },
  { id: "events", label: "Community Events", href: "/dashboard/events", section: "impact" },
  { id: "employees", label: "Employees", href: "/dashboard/employees", section: "system" },
  { id: "reports", label: "Reports", href: "/dashboard/reports", section: "system" },
  { id: "notifications", label: "Notifications", href: "/dashboard/notifications", section: "system" },
  { id: "settings", label: "Settings", href: "/dashboard/settings", section: "system" },
];

export const ROLE_LABELS: Record<RoleCode, string> = {
  SUPER_ADMIN: "Super Administrator",
  COLLECTION_AGENCY: "Waste Collection Agency",
  RECYCLING_COMPANY: "Recycling Company",
  ENVIRONMENTAL_ORG: "Environmental Organization",
  CUSTOMER: "Customer",
  VOLUNTEER: "Community Volunteer",
};

export const ROLE_MODULES: Record<RoleCode, ModuleId[]> = {
  SUPER_ADMIN: [
    "overview",
    "waste-collection",
    "trucks",
    "requests",
    "inventory",
    "sorting",
    "shredding",
    "cleaning",
    "production",
    "products",
    "customers",
    "partners",
    "finance",
    "environmental",
    "events",
    "employees",
    "reports",
    "notifications",
    "settings",
  ],
  COLLECTION_AGENCY: [
    "overview",
    "waste-collection",
    "trucks",
    "requests",
    "reports",
    "notifications",
  ],
  RECYCLING_COMPANY: [
    "overview",
    "waste-collection",
    "requests",
    "inventory",
    "sorting",
    "shredding",
    "cleaning",
    "production",
    "products",
    "customers",
    "partners",
    "finance",
    "environmental",
    "employees",
    "reports",
    "notifications",
  ],
  ENVIRONMENTAL_ORG: [
    "overview",
    "environmental",
    "events",
    "partners",
    "reports",
    "notifications",
  ],
  CUSTOMER: [
    "overview",
    "requests",
    "products",
    "finance",
    "notifications",
  ],
  VOLUNTEER: [
    "overview",
    "events",
    "environmental",
    "notifications",
  ],
};

export const ROLE_PERMISSIONS: Record<RoleCode, string[]> = {
  SUPER_ADMIN: ["*"],
  COLLECTION_AGENCY: [
    "collections:read_own",
    "collections:create",
    "collections:edit_own",
    "trucks:read_own",
    "trucks:manage_own",
    "drivers:manage_own",
    "reports:collection",
    "requests:create",
    "requests:read_own",
  ],
  RECYCLING_COMPANY: [
    "collections:read",
    "collections:verify",
    "inventory:read",
    "inventory:manage",
    "production:manage",
    "products:manage",
    "customers:manage",
    "partners:read",
    "finance:manage",
    "employees:read",
    "environmental:read",
    "reports:operations",
    "requests:read_open",
    "requests:respond",
  ],
  ENVIRONMENTAL_ORG: [
    "environmental:read",
    "events:read",
    "partners:read",
    "reports:environmental",
  ],
  CUSTOMER: [
    "products:browse",
    "orders:create",
    "orders:read_own",
    "invoices:read_own",
    "requests:create",
    "requests:read_own",
  ],
  VOLUNTEER: [
    "events:read",
    "events:register",
    "events:participate",
    "environmental:read_summary",
  ],
};

export function canAccessModule(role: RoleCode, moduleId: ModuleId): boolean {
  return ROLE_MODULES[role]?.includes(moduleId) ?? false;
}

export function hasPermission(role: RoleCode, permission: string): boolean {
  const perms = ROLE_PERMISSIONS[role] ?? [];
  return perms.includes("*") || perms.includes(permission);
}
