// Shared by the storefront editor and the server. Collector details are the
// source for an explicit grading suffix; the rest of a custom title is kept.
function lemrixListingGradeChange(item) {
  const name = item?.name;
  const grader = item?.card?.grader?.trim?.().toUpperCase();
  const grade = item?.card?.grade?.trim?.();
  if (typeof name !== 'string' || !/^(?:PSA|BGS|CGC|SGC|CSG|TAG|ACE|HGA)$/.test(grader || '') ||
      !/^(?:0\.5|[1-9](?:\.[05])?|10(?:\.0)?)$/.test(grade || '')) return null;

  // Multiple grades, comparison text and titles without a simple suffix need
  // a person to review them. Do not reinterpret those custom descriptions.
  const claims = [...name.matchAll(/\b(PSA|BGS|CGC|SGC|CSG|TAG|ACE|HGA)[ \t]+(?:grade[ \t]+)?(10(?:\.0)?|[1-9](?:\.[05])?|0\.5)(?=$|[^a-z0-9./])/gi)];
  const suffix = name.match(/\b(PSA|BGS|CGC|SGC|CSG|TAG|ACE|HGA)([ \t]+(?:grade[ \t]+)?)(10(?:\.0)?|[1-9](?:\.[05])?|0\.5)([ \t]*[)\]]?[ \t]*)$/i);
  if (claims.length !== 1 || !suffix || suffix[1].toUpperCase() !== grader || Number(suffix[3]) === Number(grade)) return null;
  const corrected = name.slice(0, suffix.index) + suffix[1] + suffix[2] + String(Number(grade)) + suffix[4];
  return {name:corrected, grader, before:suffix[3], grade:String(Number(grade))};
}

function LemrixListingName(item) {
  return lemrixListingGradeChange(item)?.name ?? item?.name ?? '';
}

function LemrixListingGradeConflict(name, card) {
  const change = lemrixListingGradeChange({name, card});
  return change ? 'The title says ' + change.grader + ' ' + change.before + ', but the collector details say ' + change.grader + ' ' + change.grade + '.' : '';
}
