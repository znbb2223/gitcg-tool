// Shared by the live referee and the offline importer. Older reports with
// unsplit illegal/payment counts are kept as originally classified.
export const faultCounts = () => ({io:0,illegal:0,payment:0,timeout:0,engine:0,aborted:0});
