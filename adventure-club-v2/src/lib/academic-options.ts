// Shared between SignupForm (choosing these at account creation) and the
// student Profile page (editing them afterward) so the two pickers can never
// drift out of sync with each other.

export const SMI = "Srishti Manipal Institute of Art, Design and Technology (SMI)";

export const OTHER_DEPARTMENTS = [
  "Manipal Institute of Technology (MIT)",
  "Department of Commerce (DOC)",
  "T. A. Pai Management Institute (TAPMI)",
  "Manipal Law School (MLS)",
  "Department of Liberal Arts, Humanities and Social Sciences (DLHS)",
  "Department of Public Policy (DPP)",
];

export const BDES = "Bachelor of Design (B.Des)";
export const BFA = "Bachelor of Fine Arts (BFA)";

export const SMI_UNDERGRAD_PROGRAMS = [BDES, BFA, "Bachelor of Vocation (B.Voc - 3 Years)"];
export const SMI_POSTGRAD_PROGRAMS = [
  "Master of Design (M.Des)",
  "Master of Arts (MA)",
  "Master of Planning (M.Plan)",
];

export const BDES_COURSES = [
  "Business Service and Systems Design (BSSD)",
  "Creative and Applied Computation (CAC)",
  "Creative Education (CE)",
  "Human Centered Design (HCD)",
  "Information Arts and Information Design Practices (IAIDP)",
  "Spatial Design*",
  "Textile Futures",
  "Visual Communication & Strategic Branding (VCSB)",
  "Industrial Arts and Design Practices (IAID)",
];

export const BFA_COURSES = ["Contemporary Art Practice", "Digital Media Arts", "Film"];

export const YEARS = ["1st Year", "2nd Year", "3rd Year", "4th Year"];

// A faculty/staff sign-up picks this instead of a real program — they have
// no course specialization or academic year, just an institution/department,
// so both SignupForm and Profile skip those fields entirely once this is
// selected.
export const FACULTY = "Faculty";

// Collected at Campus Event registration (see EventRegistration.gender) to
// let the team draw balance each team's gender split.
export const GENDERS = ["Male", "Female", "Other"];

// Anyone not from SMI is "another department" — they don't get the club
// cover, so admin views flag them and the trek's otherDeptPrice applies.
// Empty institution (old accounts, missing guest college) counts as SMI so
// nobody gets flagged on a guess.
export function isOtherDepartment(institution?: string | null): boolean {
  const v = (institution ?? "").trim();
  if (!v) return false;
  return v !== SMI && !/srishti|\bSMI\b/i.test(v);
}

// "Manipal Institute of Technology (MIT)" -> "MIT"; falls back to the name.
export function shortInstitution(institution?: string | null): string {
  const v = (institution ?? "").trim();
  const m = v.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : v;
}
