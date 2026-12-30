// The Annotate tab's proposal mode: Continuity v2 with "Split merged flies" unless the server or this browser says
// otherwise. A choice kept in the browser (localStorage) goes on counting after the default changed, so the toolbar
// says when it is not the default: FH1 12X 2026-12-18 was annotated with v1 without anybody meaning to (1,299 frames of
// its scenes to correct instead of 261).
export const CONTINUITY_DEFAULT = 2;     // until the server's own default is read (/api/annotate/scenes `options`)
export const SPLIT_DEFAULT = true;

// what is used: choice (1 / 2 / null) and pick (true / false / null) of this browser, else the server's defaults
export const proposalMode = ({ choice = null, pick = null, contDefault = CONTINUITY_DEFAULT, splitDefault = SPLIT_DEFAULT }) => {
  const cont = choice || contDefault;
  return { cont, split: cont === 2 && (pick ?? splitDefault) };
};

// said next to the choice when this browser's choice draws fewer flies than the default would, else null
export const proposalNote = (state) => {
  const used = proposalMode(state);
  const def = proposalMode({ ...state, choice: null, pick: null });
  if (used.cont < def.cont) return 'This browser uses the older proposals (v1): more flies left to draw by hand';
  if (used.cont === def.cont && def.split && !used.split) return 'This browser does not split merged flies: two touching flies can get one box';
  return null;
};
