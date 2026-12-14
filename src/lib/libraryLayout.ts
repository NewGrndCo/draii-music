// Reserved, non-rendering profile setting in the existing frontend_sections
// array. The bang also hides it from older homepage renderers during rollback.
const GRID_SETTING = '!library-layout:grid';

export function getLibraryLayout(sections: readonly string[] | null | undefined) {
  return sections?.includes(GRID_SETTING) ? 'grid' : 'cover-flow';
}

export function homepageSections(sections: readonly string[]) {
  return sections.filter(section => section !== GRID_SETTING);
}

export function setLibraryLayout(sections: readonly string[], layout: 'cover-flow' | 'grid') {
  const homepage = homepageSections(sections);
  return layout === 'grid' ? [...homepage, GRID_SETTING] : homepage;
}
