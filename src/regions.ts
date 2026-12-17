// GSP group (the Octopus API's group_id) to NESO Carbon Intensity region. This table is this
// project's own, not an official mapping from either API: both sides describe the same 14
// distribution (DNO) licence areas, matched here by area. Names are NESO's `shortname`.
export const GSP_GROUPS = {
  _A: { regionId: 10, name: 'East England' },
  _B: { regionId: 9, name: 'East Midlands' },
  _C: { regionId: 13, name: 'London' },
  _D: { regionId: 6, name: 'North Wales & Merseyside' },
  _E: { regionId: 8, name: 'West Midlands' },
  _F: { regionId: 4, name: 'North East England' },
  _G: { regionId: 3, name: 'North West England' },
  _H: { regionId: 12, name: 'South England' },
  _J: { regionId: 14, name: 'South East England' },
  _K: { regionId: 7, name: 'South Wales' },
  _L: { regionId: 11, name: 'South West England' },
  _M: { regionId: 5, name: 'Yorkshire' },
  _N: { regionId: 2, name: 'South Scotland' },
  _P: { regionId: 1, name: 'North Scotland' },
} as const;

export type GspGroup = keyof typeof GSP_GROUPS;

export const isGspGroup = (value: string): value is GspGroup => Object.hasOwn(GSP_GROUPS, value);
