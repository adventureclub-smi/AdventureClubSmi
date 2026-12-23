export type PaymentRecord = {
  id: string;
  type: "INITIAL" | "SECOND" | "FINAL";
  amount: number;
  status: string;
  reference: string | null;
  notes: string | null;
  createdAt: string;
};

export type PaymentRegistration = {
  id: string;
  status: string;

  initialPaymentPaid: boolean;
  initialPaymentDidNotPay: boolean;
  secondPaymentPaid: boolean;
  secondPaymentDidNotPay: boolean;
  secondPaymentUnlocked: boolean;
  finalPaymentPaid: boolean;
  finalPaymentDidNotPay: boolean;
  finalPaymentPaidAtOnce: boolean;
  finalPaymentNoShow?: boolean;
  initialPaymentNote?: string | null;
  secondPaymentNote?: string | null;
  finalPaymentNote?: string | null;
  finalPaymentUnlocked: boolean;

  bondFormSubmitted: boolean;

  paymentAmount: number | null;
  paymentMethod: string | null;
  paymentPortal: boolean;
  offlinePaymentCreated: boolean;
  offlinePaymentVerified: boolean;

  whatsappInviteSentAt: string | null;
  whatsappGroupJoined: boolean;

  hiddenFromPayments?: boolean;

  user: {
    fullName: string;
    clubId: string;
    email?: string;
    phoneNumber?: string;
    year?: string;
    course?: string | null;
    institution?: string | null;
    department?: string | null;
    collegeRollNumber?: string | null;
    upiId?: string | null;
    upiPhone?: string | null;
  } | null;

  guestName: string | null;
  guestRollNo?: string | null;
  guestYear?: string | null;
  guestCourse?: string | null;
  guestInstitution?: string | null;
  guestDepartment?: string | null;
  guestPhoneNumber?: string | null;

  payments?: PaymentRecord[];

  trek?: {
    installments?: number;
    isHistorical?: boolean;
    whatsappGroupLink?: string | null;
    otherDeptPrice?: number | null;
    price?: number;
  };
};

// Where the participant studies: the account's institution, or the college a
// guest typed in.
export function participantInstitution(r: PaymentRegistration): string | null {
  return r.user?.institution ?? r.guestInstitution ?? null;
}
