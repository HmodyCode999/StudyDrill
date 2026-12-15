import arArchive from '@lan/ar/archive.json';
import arCatalog from '@lan/ar/catalog.json';
import arChapter from '@lan/ar/chapter.json';
import arCommon from '@lan/ar/common.json';
import arDrill from '@lan/ar/drill.json';
import arHelp from '@lan/ar/help.json';
import arLayout from '@lan/ar/layout.json';
import arLibrary from '@lan/ar/library.json';
import arMock from '@lan/ar/mock.json';
import arOrganize from '@lan/ar/organize.json';
import arSdtf from '@lan/ar/sdtf.json';
import arSession from '@lan/ar/session.json';
import arSettings from '@lan/ar/settings.json';
import arStudio from '@lan/ar/studio.json';
import arSubject from '@lan/ar/subject.json';

import enArchive from '@lan/en/archive.json';
import enCatalog from '@lan/en/catalog.json';
import enChapter from '@lan/en/chapter.json';
import enCommon from '@lan/en/common.json';
import enDrill from '@lan/en/drill.json';
import enHelp from '@lan/en/help.json';
import enLayout from '@lan/en/layout.json';
import enLibrary from '@lan/en/library.json';
import enMock from '@lan/en/mock.json';
import enOrganize from '@lan/en/organize.json';
import enSdtf from '@lan/en/sdtf.json';
import enSession from '@lan/en/session.json';
import enSettings from '@lan/en/settings.json';
import enStudio from '@lan/en/studio.json';
import enSubject from '@lan/en/subject.json';

export const AR_DICTIONARY_MODULES = {
  common: arCommon,
  layout: arLayout,
  catalog: arCatalog,
  library: arLibrary,
  subject: arSubject,
  chapter: arChapter,
  drill: arDrill,
  session: arSession,
  mock: arMock,
  studio: arStudio,
  sdtf: arSdtf,
  archive: arArchive,
  organize: arOrganize,
  help: arHelp,
  settings: arSettings,
} as const;

export const EN_DICTIONARY_MODULES = {
  common: enCommon,
  layout: enLayout,
  catalog: enCatalog,
  library: enLibrary,
  subject: enSubject,
  chapter: enChapter,
  drill: enDrill,
  session: enSession,
  mock: enMock,
  studio: enStudio,
  sdtf: enSdtf,
  archive: enArchive,
  organize: enOrganize,
  help: enHelp,
  settings: enSettings,
} as const;

export type DictionaryModuleName = keyof typeof AR_DICTIONARY_MODULES;

export const DICTIONARY_MODULE_NAMES = Object.keys(
  AR_DICTIONARY_MODULES
) as DictionaryModuleName[];

function assertUniqueNamespaceKeys(
  locale: string,
  modules: Record<string, Record<string, unknown>>
): void {
  const seen = new Map<string, string>();
  for (const [moduleName, dict] of Object.entries(modules)) {
    for (const namespaceKey of Object.keys(dict)) {
      const owner = seen.get(namespaceKey);
      if (owner) {
        throw new Error(
          `Duplicate i18n namespace "${namespaceKey}" in locale "${locale}" (${owner}.json and ${moduleName}.json)`
        );
      }
      seen.set(namespaceKey, moduleName);
    }
  }
}

assertUniqueNamespaceKeys('ar', AR_DICTIONARY_MODULES);
assertUniqueNamespaceKeys('en', EN_DICTIONARY_MODULES);

export const arDict = {
  ...arCommon,
  ...arLayout,
  ...arCatalog,
  ...arLibrary,
  ...arSubject,
  ...arChapter,
  ...arDrill,
  ...arSession,
  ...arMock,
  ...arStudio,
  ...arSdtf,
  ...arArchive,
  ...arOrganize,
  ...arHelp,
  ...arSettings,
} as const;

export const enDict = {
  ...enCommon,
  ...enLayout,
  ...enCatalog,
  ...enLibrary,
  ...enSubject,
  ...enChapter,
  ...enDrill,
  ...enSession,
  ...enMock,
  ...enStudio,
  ...enSdtf,
  ...enArchive,
  ...enOrganize,
  ...enHelp,
  ...enSettings,
} as const;
