export interface FAQItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: FAQItem[] = [
  {
    question: "Where do the wait times come from?",
    answer:
      "From the clinics themselves. Many urgent care clinics use the ClockwiseMD online check-in system (made by Experity), which can publish an estimated wait range and the number of patients in line. CityMD publishes a walk-in wait on its own website, and many hospital systems show their urgent care waits on their Epic MyChart \"On My Way\" page. We read these published figures about every 30 minutes. Each clinic page says which source its number comes from.",
  },
  {
    question: "Will I be seen in the time shown?",
    answer:
      "Not necessarily. The figure is the clinic's own estimate for someone checking in now. Patients who checked in online earlier, or who have more serious symptoms, may be seen first, and a few new arrivals can change the wait quickly.",
  },
  {
    question: "Why doesn't my local urgent care clinic appear?",
    answer:
      "We only list clinics that publish a live wait estimate we can read. Many clinics don't publish one, or use a check-in system that doesn't share it publicly. We don't invent estimates for clinics that don't publish them.",
  },
  {
    question: "Why does a clinic say 'No wait posted right now'?",
    answer:
      "The clinic's system isn't publishing an estimate at the moment. That usually means it's closed, has stopped taking patients for the day, is at capacity, or has switched online check-in off. Call the clinic if you're unsure.",
  },
  {
    question: "Should I go to urgent care or the emergency room?",
    answer:
      "Urgent care is for problems that need care today but aren't life-threatening, like a sore throat, a sprain or a cut that needs stitches. Chest pain, trouble breathing, stroke symptoms, severe bleeding or a serious injury need an emergency room. If it could be an emergency, call 911.",
  },
  {
    question: "Why are CityMD and MyChart On My Way waits shown separately?",
    answer:
      "CityMD publishes a single number of minutes for walk-ins, ClockwiseMD clinics publish an estimated range, and health systems using MyChart On My Way word their figure their own way (for example \"20 minutes or less\"). They're different measures, so we never rank them against each other and we show each one as published.",
  },
  {
    question: "How often is the data updated?",
    answer:
      "We check every clinic about every 30 minutes and rebuild the site afterward. Each clinic page shows when we last checked. A reading more than two hours old is not shown as current.",
  },
  {
    question: "Can I check in online through this site?",
    answer:
      "No. We link to each clinic's own check-in page, where the clinic handles your details directly. We don't collect any personal or health information.",
  },
  {
    question: "Do you list emergency vets?",
    answer:
      "Yes, where an emergency or urgent-care animal hospital publishes a live wait through the same check-in systems. They have their own section. Emergency vets always see the most critical animals first.",
  },
  {
    question: "Is this an official site?",
    answer:
      "No. UrgentWaits is an independent site. We aren't affiliated with any clinic, with Experity/ClockwiseMD, CityMD or Epic (MyChart), and nothing here is medical advice.",
  },
];
