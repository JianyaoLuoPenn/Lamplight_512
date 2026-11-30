/** Local Penn undergraduate reference. Free text remains available for graduate programs.
 * College names/codes: the College's published directory (minor-only entries excluded).
 * Wharton entries are concentrations, not separate degrees.
 */
export const PENN_MAJOR_SOURCES = [
  {label:"College majors",url:"https://www.college.upenn.edu/academics/arts-sciences-curriculum/major/college-majors"},
  {label:"Engineering programs",url:"https://www.engineering.upenn.edu/academics/programs/"},
  {label:"Wharton concentrations",url:"https://undergrad-inside.wharton.upenn.edu/concentrations/"},
  {label:"Nursing",url:"https://www.nursing.upenn.edu/academics/bachelor-of-science-in-nursing-bsn/"},
] as const;

export type PennMajor = {name:string; schoolGroupId:string; kind:"Major" | "Concentration" | "Program"; code?:string};
const college: [string,string][] = [
  ["Africana Studies","AFRC"],["Ancient History","ANCH"],["Anthropology","ANTH"],
  ["Architecture","ARCH"],["Biochemistry","BCHE"],["Biology","BIOL"],["Biophysics","BIOP"],
  ["Chemistry","CHEM"],["Cinema and Media Studies","CIMS"],["Classical Studies","CLST"],
  ["Cognitive Science","COGS"],["Communication","COMM"],["Comparative Literature","COML"],
  ["Criminology","CRIM"],["Design","DSGN"],["Digital Humanities","DHUM"],
  ["Earth and Environmental Science","EASC"],["East Asian Languages and Civilizations","EALC"],
  ["Economics","ECOQ"],["English","ENGL"],["Environmental Studies","ENVS"],["Fine Arts","FNAR"],
  ["French and Francophone Studies","FRFS"],["Gender, Sexuality and Women's Studies","GSWS"],
  ["German","GRMN"],["Health and Societies","HSOC"],["Hispanic Studies","HSPN"],
  ["History","HIST"],["History of Art","ARTH"],["Individualized Major","INDM"],
  ["International Relations","INTR"],["Italian Studies","ITST"],["Jewish Studies","JWST"],
  ["Latin American and Latinx Studies","LALS"],["Law and Society","LAWS"],["Linguistics","LING"],
  ["Logic, Information and Computation","LGIC"],["Mathematical Economics","MAEC"],
  ["Mathematics","MATH"],["Middle Eastern Languages and Cultures","MELC"],
  ["Modern Middle Eastern Studies","MMES"],["Music","MUSC"],["Neuroscience","NRSC"],
  ["Nutrition Science","NTSC"],["Philosophy","PHIL"],["Philosophy, Politics and Economics","PPE"],
  ["Physics","PHYS"],["Political Science","PSCI"],["Psychology","PSYC"],["Religious Studies","RELS"],
  ["Romance Languages Dual Major","ROML"],["Russian and East European Studies","REES"],
  ["Science, Technology and Society","STSC"],["Sociology","SOCI"],["South Asia Studies","SAST"],
  ["Theatre Arts","THAR"],["Urban Studies","URBS"],["Visual Studies","VLST"],
];
const engineering = [
  "Artificial Intelligence","Bioengineering","Chemical and Biomolecular Engineering",
  "Computer Engineering","Computer Science","Digital Media Design","Electrical Engineering",
  "Materials Science and Engineering","Mechanical Engineering and Applied Mechanics",
  "Networked and Social Systems Engineering","Systems Science and Engineering",
  "Biomedical Science","Computational Biology",
];
const business = [
  "Accounting","Artificial Intelligence for Business","Behavioral Economics","Business Analytics",
  "Business Economics & Public Policy","Entrepreneurship & Innovation",
  "Environmental, Social and Governance Factors for Business","Finance",
  "Health Care Management & Policy","Impact, Value and Sustainable Business",
  "Leading Across Differences","Legal Studies & Business Ethics","Management","Marketing",
  "Marketing & Communication","Marketing & Operations Management","Operations, Information & Decisions",
  "Real Estate","Retailing","Statistics and Data Science","Individualized",
];
export const PENN_MAJORS: readonly PennMajor[] = [
  ...college.map(([name,code]):PennMajor => ({
    name,code,kind:"Major",
    schoolGroupId:["Architecture","Design","Fine Arts"].includes(name) ? "design-architecture"
      : name==="Communication" ? "communication-media" : "arts-sciences",
  })),
  ...engineering.map((name):PennMajor => ({name,schoolGroupId:"engineering",kind:"Major"})),
  ...business.map((name):PennMajor => ({name,schoolGroupId:"business",kind:"Concentration"})),
  {name:"Nursing",schoolGroupId:"health-medicine",kind:"Major"},
  {name:"Huntsman Program in International Studies and Business",schoolGroupId:"business",kind:"Program"},
  {name:"Vagelos Integrated Program in Energy Research",schoolGroupId:"engineering",kind:"Program"},
  {name:"Vagelos Program in Life Sciences and Management",schoolGroupId:"business",kind:"Program"},
  {name:"Vagelos Scholars Program in Molecular Life Sciences",schoolGroupId:"arts-sciences",kind:"Program"},
];
