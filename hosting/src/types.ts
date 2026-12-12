// טיפוסים מינימליים לתצוגה - משקפים את אובייקטי ה-API (ראו functions/src/types).

export interface DashboardSummary {
  month: { from: string; to: string };
  newLeads: { count: number; from: string; to: string };
  lomdasToOpenThisMonth: number;
  activeLomdas: number;
  licensesEndingThisMonth: number;
  activeLomdasByClient: Record<string, number>;
}

export interface Lead {
  id: string;
  companyName: string;
  contactName?: string;
  phone?: string;
  source: string;
  status: string;
  createdAt: string;
}

export interface Client {
  id: string;
  name: string;
  taxId: string;
  createdAt: string;
}

export interface Lomda {
  id: string;
  clientId: string;
  type: string;
  userCount?: number;
  lmsSystem: string;
  status: string;
  licenseStartDate: string;
  licenseEndDate: string;
}
