// Six FICTIONAL companies. All names, firms and domains are invented.
// Case dates are relative to today so the expected signal levels hold on any demo date.
(function (CIV) {
  function daysAgo(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  const COMPANIES = [
    {
      id: "sunpeak-solar",
      name: "SunPeak Solar Leads LLC",
      industry: "Solar lead generation",
      state: "AZ",
      employees: "50–100",
      revenueBand: "$10M–$25M",
      website: "sunpeak-leads.example",
      cases: [
        { filed: daysAgo(40), court: "D. Ariz.", claimType: "ATDS", plaintiffFirm: "Halvorsen & Pike LLP", status: "Open", outcomeUsd: null },
        { filed: daysAgo(200), court: "D. Ariz.", claimType: "Text", plaintiffFirm: "Halvorsen & Pike LLP", status: "Settled", outcomeUsd: 85000 },
        { filed: daysAgo(500), court: "C.D. Cal.", claimType: "Prerecorded", plaintiffFirm: "Ostrander Legal Group", status: "Dismissed", outcomeUsd: null }
      ],
      signals: { consentLanguage: "no", optOutWording: "unclear", dncPolicy: "no" },
      baseRate: { industrySuitsPer1000Firms: 14.2 },
      severity: { lowUsd: 25000, medianUsd: 95000, highUsd: 450000 },
      boundDate: daysAgo(400),
      priorLevel: "Watch",
      fallback: {
        snapshot: {
          summary: "SunPeak Solar Leads shows Elevated TCPA signals.\nThree suits were filed in the last 24 months, and one is still open.\nOne plaintiff firm has filed twice, and public consent and DNC signals are missing."
        },
        caseAssessment: {
          plaintiffPlaybook: "Halvorsen & Pike LLP has filed two of the three suits on record: one ATDS claim that is still open and one text-message claim that settled for $85,000. The repeat filing suggests the firm is tracking this company's outreach. Expect discovery requests focused on dialing systems, lead sources and consent records.",
          defenseAngles: [
            "Test whether the dialing platform meets the ATDS definition used in the circuit.",
            "Ask lead vendors for consent records tied to each number called.",
            "Check whether the named plaintiffs' numbers appear on the company's internal do-not-call list.",
            "Review arbitration terms in lead-form disclosures."
          ]
        },
        signalCard: {
          underwriterNote: "Signals have moved from Watch at bind to Elevated. A new ATDS suit was filed in the last two months by a firm that has sued this insured before. Consent and DNC signals are both marked no. Consider a closer review at renewal."
        },
        peMemo: {
          exposureSummary: "SunPeak shows Elevated TCPA signals. One suit is open, one settled for $85,000 and one was dismissed. A single plaintiff firm accounts for two filings, and public consent and DNC signals are missing. Solar lead generation has a high industry base rate of 14.2 suits per 1,000 firms.",
          managementQuestions: [
            "Which dialing and texting platforms does the company use, and who configured them?",
            "How is consent captured on lead forms, and can records be produced per phone number?",
            "Is there a written DNC policy, and when was it last updated?",
            "What is the status and current reserve for the open ATDS suit?",
            "Which lead vendors supply contact data, and do contracts include indemnities?"
          ]
        }
      }
    },
    {
      id: "meridian-recovery",
      name: "Meridian Recovery Group",
      industry: "Debt collection",
      state: "OH",
      employees: "200–500",
      revenueBand: "$25M–$50M",
      website: "meridian-recovery.example",
      cases: [
        { filed: daysAgo(90), court: "N.D. Ohio", claimType: "Prerecorded", plaintiffFirm: "Ostrander Legal Group", status: "Open", outcomeUsd: null },
        { filed: daysAgo(420), court: "S.D. Ohio", claimType: "ATDS", plaintiffFirm: "Brannock Consumer Law", status: "Settled", outcomeUsd: 140000 },
        { filed: daysAgo(900), court: "N.D. Ohio", claimType: "DNC", plaintiffFirm: "Brannock Consumer Law", status: "Judgment", outcomeUsd: 210000 }
      ],
      signals: { consentLanguage: "unclear", optOutWording: "yes", dncPolicy: "unclear" },
      baseRate: { industrySuitsPer1000Firms: 22.5 },
      severity: { lowUsd: 40000, medianUsd: 150000, highUsd: 600000 },
      boundDate: daysAgo(300),
      priorLevel: "Elevated",
      fallback: {
        snapshot: {
          summary: "Meridian Recovery Group shows Elevated TCPA signals.\nTwo suits were filed in the last 24 months, including one open prerecorded-call claim.\nBrannock Consumer Law has filed two suits, and consent and DNC signals are unclear."
        },
        caseAssessment: {
          plaintiffPlaybook: "Brannock Consumer Law has filed two suits against Meridian: an ATDS claim that settled for $140,000 and an older DNC claim that ended in a $210,000 judgment. Ostrander Legal Group filed the current open prerecorded-call suit. Both firms tend to focus on call logs and the timing of opt-out requests.",
          defenseAngles: [
            "Confirm whether calls were made to numbers provided by the debtor at account opening.",
            "Gather call logs showing how quickly opt-out requests were honored.",
            "Review whether prerecorded messages carried the required identification and opt-out wording.",
            "Assess whether any calls fall under exemptions for informational debt messages."
          ]
        },
        signalCard: {
          underwriterNote: "Signals were Elevated at bind and remain Elevated. A new prerecorded-call suit was filed in the last six months. Prior outcomes include a $140,000 settlement and a $210,000 judgment. Consent and DNC signals remain unclear."
        },
        peMemo: {
          exposureSummary: "Meridian shows Elevated TCPA signals. Two suits were filed in the last 24 months and one remains open. Past outcomes total $350,000 across a settlement and a judgment. Debt collection carries the highest base rate in this sample at 22.5 suits per 1,000 firms.",
          managementQuestions: [
            "How are prerecorded messages scripted and reviewed?",
            "How long does it take to honor an opt-out request across all systems?",
            "Which accounts are dialed using numbers obtained from skip-tracing?",
            "What is the defense budget for the open prerecorded-call suit?",
            "Have any client creditors raised TCPA concerns in contract reviews?"
          ]
        }
      }
    },
    {
      id: "harborline-insurance",
      name: "Harborline Insurance Agency",
      industry: "Insurance agency",
      state: "FL",
      employees: "20–50",
      revenueBand: "$5M–$10M",
      website: "harborline-agency.example",
      cases: [
        { filed: daysAgo(300), court: "M.D. Fla.", claimType: "Text", plaintiffFirm: "Fennimore Law PLLC", status: "Settled", outcomeUsd: 40000 }
      ],
      signals: { consentLanguage: "yes", optOutWording: "unclear", dncPolicy: "yes" },
      baseRate: { industrySuitsPer1000Firms: 9.8 },
      severity: { lowUsd: 15000, medianUsd: 45000, highUsd: 180000 },
      boundDate: daysAgo(500),
      priorLevel: "Clear",
      fallback: {
        snapshot: {
          summary: "Harborline Insurance Agency shows Watch-level TCPA signals.\nOne text-message suit was filed in the last 24 months and settled for $40,000.\nConsent and DNC signals are present; opt-out wording is unclear."
        },
        caseAssessment: {
          plaintiffPlaybook: "Fennimore Law PLLC filed the only suit on record, a text-message claim that settled for $40,000. The firm has no other filings against this company in the sample data. Text claims from this kind of firm often center on opt-out handling and message frequency.",
          defenseAngles: [
            "Confirm that texts were sent only after written consent was captured.",
            "Review whether opt-out wording appears in every campaign message.",
            "Check how STOP replies are processed and logged.",
            "Compare message volume per recipient against stated program terms."
          ]
        },
        signalCard: {
          underwriterNote: "Signals have moved from Clear at bind to Watch. One text-message suit was filed and settled for $40,000. Consent and DNC signals are present, but opt-out wording is unclear. Monitor for further filings."
        },
        peMemo: {
          exposureSummary: "Harborline shows Watch-level TCPA signals. One text-message suit settled for $40,000 and no suits are open. Consent and DNC signals are present; opt-out wording is unclear. Insurance agencies in this sample have a base rate of 9.8 suits per 1,000 firms.",
          managementQuestions: [
            "Which texting platform is used, and how are STOP replies handled?",
            "Were changes made to texting practices after the settled suit?",
            "Do purchased leads come with consent records for text messages?",
            "Who reviews new outbound campaigns before launch?"
          ]
        }
      }
    },
    {
      id: "brightnest-home",
      name: "BrightNest Home Services",
      industry: "Home services",
      state: "TX",
      employees: "100–200",
      revenueBand: "$10M–$25M",
      website: "brightnest-home.example",
      cases: [
        { filed: daysAgo(1100), court: "N.D. Tex.", claimType: "DNC", plaintiffFirm: "Halvorsen & Pike LLP", status: "Dismissed", outcomeUsd: null }
      ],
      signals: { consentLanguage: "no", optOutWording: "yes", dncPolicy: "unclear" },
      baseRate: { industrySuitsPer1000Firms: 6.1 },
      severity: { lowUsd: 10000, medianUsd: 35000, highUsd: 150000 },
      boundDate: daysAgo(250),
      priorLevel: "Watch",
      fallback: {
        snapshot: {
          summary: "BrightNest Home Services shows Watch-level TCPA signals.\nNo suits were filed in the last 24 months; one older DNC suit was dismissed.\nPublic consent wording is missing and DNC policy is unclear."
        },
        caseAssessment: {
          plaintiffPlaybook: "Halvorsen & Pike LLP filed the only suit on record, a DNC claim that was dismissed. There are no recent filings. The same firm is active against other companies in this sample, so it may still be watching home-services outreach.",
          defenseAngles: [
            "Document how the dismissed DNC claim was resolved and keep those records ready.",
            "Add clear consent wording to web and phone lead capture.",
            "Confirm that the national DNC list is scrubbed before each campaign.",
            "Keep an internal do-not-call list and log every addition."
          ]
        },
        signalCard: {
          underwriterNote: "Signals were Watch at bind and remain Watch. There are no suits in the last 24 months, but public consent wording is missing and DNC policy is unclear. One older DNC suit was dismissed."
        },
        peMemo: {
          exposureSummary: "BrightNest shows Watch-level TCPA signals. There are no open or recent suits; one older DNC claim was dismissed. Public consent wording is missing and DNC policy is unclear. Home services have a base rate of 6.1 suits per 1,000 firms.",
          managementQuestions: [
            "How are customer phone numbers collected for follow-up calls?",
            "Is the national DNC list scrubbed, and how often?",
            "Is there a written internal do-not-call policy?",
            "Do any outside call centers or lead sellers contact customers on the company's behalf?"
          ]
        }
      }
    },
    {
      id: "tallyfold-software",
      name: "Tallyfold Software Inc.",
      industry: "SaaS",
      state: "CO",
      employees: "50–100",
      revenueBand: "$10M–$25M",
      website: "tallyfold.example",
      cases: [],
      signals: { consentLanguage: "yes", optOutWording: "yes", dncPolicy: "yes" },
      baseRate: { industrySuitsPer1000Firms: 0.9 },
      severity: { lowUsd: 5000, medianUsd: 20000, highUsd: 90000 },
      boundDate: daysAgo(180),
      priorLevel: "Clear",
      fallback: {
        snapshot: {
          summary: "Tallyfold Software shows Clear TCPA signals.\nNo suits are on record.\nConsent, opt-out and DNC signals are all present."
        },
        caseAssessment: {
          plaintiffPlaybook: "No plaintiff firm has filed a suit against Tallyfold in the sample data. There is no filing pattern to describe. Any future claim would most likely involve marketing texts or sales calls to trial users.",
          defenseAngles: [
            "Keep consent records for any sales texts sent to trial users.",
            "Retain logs showing opt-out requests are honored.",
            "Confirm that sales teams scrub numbers against the national DNC list.",
            "Review vendor contracts for any outsourced outbound calling."
          ]
        },
        signalCard: {
          underwriterNote: "Signals were Clear at bind and remain Clear. No suits are on record, and consent, opt-out and DNC signals are all present. SaaS has a low industry base rate in this sample."
        },
        peMemo: {
          exposureSummary: "Tallyfold shows Clear TCPA signals. No suits are on record, and consent, opt-out and DNC signals are all present. SaaS has the lowest base rate in this sample at 0.9 suits per 1,000 firms.",
          managementQuestions: [
            "Does the sales team make outbound calls or send texts, and at what volume?",
            "How is consent recorded for product and marketing texts?",
            "Are there plans to expand outbound sales after the transaction?"
          ]
        }
      }
    },
    {
      id: "cobblestone-market",
      name: "Cobblestone Market Co.",
      industry: "Regional retail",
      state: "PA",
      employees: "500–1,000",
      revenueBand: "$50M–$100M",
      website: "cobblestone-market.example",
      cases: [
        { filed: daysAgo(1500), court: "E.D. Pa.", claimType: "DNC", plaintiffFirm: "Fennimore Law PLLC", status: "Dismissed", outcomeUsd: null }
      ],
      signals: { consentLanguage: "yes", optOutWording: "yes", dncPolicy: "unclear" },
      baseRate: { industrySuitsPer1000Firms: 2.4 },
      severity: { lowUsd: 8000, medianUsd: 30000, highUsd: 120000 },
      boundDate: daysAgo(350),
      priorLevel: "Clear",
      fallback: {
        snapshot: {
          summary: "Cobblestone Market Co. shows Clear TCPA signals.\nNo suits were filed in the last 24 months; one older DNC suit was dismissed.\nConsent and opt-out signals are present; DNC policy is unclear."
        },
        caseAssessment: {
          plaintiffPlaybook: "Fennimore Law PLLC filed the only suit on record, an older DNC claim that was dismissed. There are no recent filings. The firm's other activity in this sample involves text-message claims.",
          defenseAngles: [
            "Keep records from the dismissed DNC claim available.",
            "Publish a written DNC policy to remove the unclear signal.",
            "Confirm that loyalty-program texts include opt-out wording.",
            "Check that store-level staff do not run their own texting lists."
          ]
        },
        signalCard: {
          underwriterNote: "Signals were Clear at bind and remain Clear. No suits were filed in the last 24 months. One older DNC suit was dismissed. DNC policy is unclear but other signals are present."
        },
        peMemo: {
          exposureSummary: "Cobblestone shows Clear TCPA signals. No suits are open or recent; one older DNC claim was dismissed. Regional retail has a base rate of 2.4 suits per 1,000 firms in this sample.",
          managementQuestions: [
            "How are loyalty-program members enrolled in texts?",
            "Is there a written DNC policy, and who owns it?",
            "Do individual stores send their own promotional texts?"
          ]
        }
      }
    }
  ];

  CIV.data = {
    getCompanies() {
      return COMPANIES;
    },
    getCompany(id) {
      return COMPANIES.find(c => c.id === id) || null;
    }
  };
})(window.CIV = window.CIV || {});
