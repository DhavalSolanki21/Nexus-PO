import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(256),
}).strict();

export const bootstrapAdminSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(256),
}).strict();

export const companySettingsSchema = z.object({
  legal_name: z.string().trim().min(1).max(200).optional(),
  trade_name: z.string().trim().min(1).max(200).optional(),
  base_currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  fy_start_month: z.number().int().min(1).max(12).optional(),
  inventory_mode: z.enum(["order_balance", "stock_ledger"]).optional(),
  allow_negative_stock: z.boolean().optional(),
  so_approval_threshold_minor: z.number().int().nonnegative().optional(),
  po_approval_threshold_minor: z.number().int().nonnegative().optional(),
  po_admin_threshold_minor: z.number().int().nonnegative().optional(),
  default_signatory_name: z.string().trim().max(120).nullable().optional(),
  default_signatory_designation: z.string().trim().max(120).nullable().optional(),
  gstin: z.string().trim().max(15).nullable().optional(),
  iec: z.string().trim().max(10).nullable().optional(),
  lut_arn: z.string().trim().max(100).nullable().optional(),
  lut_valid_from: z.string().date().nullable().optional(),
  lut_valid_to: z.string().date().nullable().optional(),
  address_json: z.string().max(5000).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  version: z.number().int().positive(),
}).strict().refine((value) => Object.keys(value).some((key) => key !== "version"), "At least one setting is required");

export const exchangeRateSchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  rate_date: z.string().date(),
  rate_to_inr: z.string().regex(/^(?=.*[1-9])\d{1,12}(?:\.\d{1,6})?$/),
  rate_type: z.enum(["customs_export", "customs_import", "rbi_reference", "bank", "manual"]),
  source: z.string().trim().max(120).optional(),
}).strict();

export type LoginInput = z.infer<typeof loginSchema>;
export type BootstrapAdminInput = z.infer<typeof bootstrapAdminSchema>;
export type CompanySettingsInput = z.infer<typeof companySettingsSchema>;
