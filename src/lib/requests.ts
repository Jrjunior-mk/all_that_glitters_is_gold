import type { RoleCode } from "./rbac";

export type RequestType = "WASTE_PICKUP" | "DELIVERY_SLOT" | "PRODUCT_ENQUIRY" | "PLASTIC_AVAILABILITY";
export type RequestStatus = "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "COMPLETED";
export type MessageKind = "REPLY" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "COMPLETED";

export const REQUEST_TYPE_LABELS: Record<RequestType, string> = {
  WASTE_PICKUP: "Waste Pickup",
  DELIVERY_SLOT: "Delivery Slot Booking",
  PRODUCT_ENQUIRY: "Recycled Product Enquiry",
  PLASTIC_AVAILABILITY: "Plastic Availability",
};

export const REQUEST_TYPE_HELP: Record<RequestType, string> = {
  WASTE_PICKUP: "Ask a recycling company to collect plastic waste from your premises.",
  DELIVERY_SLOT: "Ask a recycling company to accept a load at their plant on a chosen date.",
  PRODUCT_ENQUIRY: "Ask for a quote or availability on recycled boards or furniture.",
  PLASTIC_AVAILABILITY: "Tell recycling companies that plastic is available and ask whether they can collect or receive it.",
};

// Which request types each requester role may raise
export const ALLOWED_TYPES_BY_ROLE: Partial<Record<RoleCode, RequestType[]>> = {
  CUSTOMER: ["WASTE_PICKUP", "PLASTIC_AVAILABILITY", "PRODUCT_ENQUIRY"],
  COLLECTION_AGENCY: ["DELIVERY_SLOT", "PLASTIC_AVAILABILITY"],
};

// Types where a place and a pickup/delivery date make sense
export const LOGISTICS_TYPES: RequestType[] = ["WASTE_PICKUP", "DELIVERY_SLOT"];

export const STATUS_LABELS: Record<RequestStatus, string> = {
  PENDING: "Awaiting response",
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
};

export const REQUESTER_ROLES: RoleCode[] = ["CUSTOMER", "COLLECTION_AGENCY"];
