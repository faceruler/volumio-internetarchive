'use strict';

// Browse UX: case-insensitive artist merge, newest dates first,
// date rows include venue/title, source rows always shown.

var assert = require('assert');
var path = require('path');

process.chdir(path.join(__dirname, '..'));

function fakeContext() {
  return {
    coreCommand: {
      pluginManager: {
        getConfigurationFile: function() { return path.join(__dirname, '..', 'config.json'); },
        getPlugin: function() { return {}; }
      },
      volumioAddToBrowseSources: function() {},
      sharedVars: { get: function() { return 'en'; } },
      i18nJson: function() { return { then: function() { return { fail: function() {} }; } }; },
      pushToastMessage: function() {},
      stateMachine: { getTrack: function() { return {}; }, currentPosition: 0 },
      servicePushState: function() {}
    },
    logger: { info: function() {}, error: function() {} },
    configManager: {}
  };
}

var Controller = require('../index.js');
var plugin = new Controller(fakeContext());
var featuredArtistsSetting;
plugin.config = {
  get: function(k, d) {
    if (k === 'collections') return 'etree, NYCTaper, taperssection';
    if (k === 'resultsLimit') return 100;
    if (k === 'artistIndexThreshold') return 4000;
    if (k === 'featuredArtists' && featuredArtistsSetting !== undefined) return featuredArtistsSetting;
    return d;
  },
  set: function(k, value) {
    if (k === 'featuredArtists') featuredArtistsSetting = value;
  },
  loadFile: function() {}
};
plugin.serviceName = 'volumio-internetarchive';
plugin.loadI18nStrings();

var fails = 0;
function check(cond, msg) {
  try {
    assert(cond, msg);
    console.log('PASS: ' + msg);
  } catch (e) {
    fails++;
    console.log('FAIL: ' + msg);
  }
}

function asP(p) {
  return new Promise(function(res, rej) { p.then(res).fail(rej); });
}

function stubQuery(docsOrJson) {
  plugin.runQuery = function(cmd, defer, context, onSuccess) {
    var payload = typeof docsOrJson === 'string' ? docsOrJson : JSON.stringify(docsOrJson);
    try { onSuccess(payload); } catch (e) { defer.reject(e); }
  };
}

var sparsePhishDescription = [
  'Phish',
  'July 21st, 1993',
  'H.O.R.D.E. Festival',
  'Orange County Fairgrounds, Middletown, NY',
  '',
  'Master:',
  "Nakamichi CM300's&gt;Sony D5&gt;Sony D5",
  'by John White, patched from Daniel Petrafesa'
].join('<br />');
var livePhishDescription = 'Phish\u00a01993-07-21\u00a0Orange County Fairgrounds, Middletown, NY\u00a0' +
  "Master: Nakamichi CM300's&gt;Sony D5&gt;Sony D5 by John White, patched from Daniel Petrafesa " +
  'Conversion: Cass(m)&gt;Onkyo TA-6711&gt;Tascam DA-20&gt;FLAC';
var livePhishDoc;
var titleOnlyPhishDoc;

// --- artist case merge ---
var names = plugin.flattenCreators(['phish', 'Phish', 'PHISH', 'Trey Anastasio']);
check(names.filter(function(n) { return n.toLowerCase() === 'phish'; }).length === 1,
  'flattenCreators merges Phish casing (got ' + JSON.stringify(names) + ')');
check(names.indexOf('Phish') !== -1 || names.indexOf('PHISH') !== -1,
  'prefers mixed/upper display over all-lowercase (got ' + JSON.stringify(names) + ')');
check(plugin.creatorMatches('phish', 'Phish'), 'creatorMatches is case-insensitive');
check(plugin.creatorMatches(['phish', 'Trey'], 'Phish'), 'creatorMatches array is case-insensitive');

plugin.sizeCache = { etree: 100 };
stubQuery(JSON.stringify(['phish', 'Phish', 'Trey Anastasio']));
asP(plugin.listArtists('etree', 'internetarchive/c/etree')).then(function(resp) {
  var titles = resp.navigation.lists[0].items.map(function(it) { return it.title; });
  check(titles.filter(function(t) { return t.toLowerCase() === 'phish'; }).length === 1,
    'artist list has one Phish (got ' + JSON.stringify(titles) + ')');
}).then(function() {
  stubQuery([
    { creator: 'Phish', year: '2024', date: '2024-07-01T00:00:00Z' },
    { creator: 'Phish', year: '1997', date: '1997-11-22T00:00:00Z' },
    { creator: 'phish', year: '2019', date: '2019-12-31T00:00:00Z' }
  ]);
  return asP(plugin.listYears('etree', 'internetarchive/c/etree/artist/Phish'));
}).then(function(resp) {
  var years = resp.navigation.lists[0].items.map(function(it) { return it.title; });
  check(years.indexOf('2019') !== -1, 'case-insensitive year match includes phish docs');
  check(years[0] === '2024' && years[years.length - 1] === '1997',
    'years newest first (got ' + JSON.stringify(years) + ')');
}).then(function() {
  stubQuery([
    {
      creator: 'Phish',
      date: '1997-11-22T00:00:00Z',
      venue: 'Hampton Coliseum',
      coverage: 'Hampton, VA',
      title: 'Phish Live at Hampton Coliseum on 1997-11-22',
      source: 'SBD > DAT',
      identifier: 'phish1997-11-22.sbd'
    },
    {
      creator: 'Phish',
      date: '1997-12-07T00:00:00Z',
      venue: '',
      coverage: '',
      title: 'Phish Live at Madison Square Garden on 1997-12-07',
      source: 'AUD',
      identifier: 'phish1997-12-07.aud'
    },
    {
      creator: 'Phish',
      date: '1997-08-16T00:00:00Z',
      venue: 'The Gorge',
      coverage: 'George, WA',
      title: 'Phish 1997-08-16',
      source: 'Matrix',
      identifier: 'phish1997-08-16.mtx'
    }
  ]);
  return asP(plugin.listShows('etree', 'internetarchive/c/etree/year/Phish/1997'));
}).then(function(resp) {
  var items = resp.navigation.lists[0].items;
  var titles = items.map(function(it) { return it.title; });
  check(titles[0].indexOf('Dec') !== -1 || titles[0].indexOf('1997-12') !== -1,
    'shows newest first (got ' + JSON.stringify(titles) + ')');
  check(titles.some(function(t) { return /Hampton/i.test(t); }),
    'show row includes venue (got ' + JSON.stringify(titles) + ')');
  check(titles.some(function(t) { return /Madison Square Garden/i.test(t); }),
    'show row falls back to title/venue parse when venue field empty');
  check(titles.some(function(t) { return /SBD/i.test(t) || /DAT/i.test(t) || /AUD/i.test(t) || /Matrix/i.test(t); }),
    'show row includes source when present (got ' + JSON.stringify(titles) + ')');
}).then(function() {
  var sparseDoc = {
    creator: 'Phish',
    date: '1993-07-21T00:00:00Z',
    title: 'Phish 1993-07-21',
    description: sparsePhishDescription,
    identifier: 'ph1993-07-21.white.flac16'
  };
  check(plugin.venueOf(sparseDoc) === 'Orange County Fairgrounds, Middletown, NY',
    'venue falls back to the location line in a recording description');
  check(plugin.sourceOf(sparseDoc) === "Nakamichi CM300's>Sony D5>Sony D5",
    'source falls back to the Master section in a recording description');
  check(plugin.venueOf({
    venue: 'Structured Venue',
    description: 'Venue: Description Venue'
  }) === 'Structured Venue', 'structured venue takes precedence over description');
  check(plugin.sourceOf({
    source: 'SBD > DAT',
    description: 'Source: AUD'
  }) === 'SBD > DAT', 'structured source takes precedence over description');

  stubQuery([sparseDoc]);
  return asP(plugin.listShows('taperssection', 'internetarchive/c/taperssection/year/Phish/1993'));
}).then(function(resp) {
  var items = resp.navigation.lists[0].items;
  check(items.length === 1 && /Orange County Fairgrounds, Middletown, NY/.test(items[0].title),
    'Phish show row uses venue details from description');
  check(items.length === 1 && /Nakamichi CM300/.test(items[0].title),
    'Phish show row uses source details from description');

  stubQuery([{
    creator: 'Phish',
    date: '1993-07-21T00:00:00Z',
    title: 'Phish 1993-07-21',
    description: sparsePhishDescription,
    identifier: 'ph1993-07-21.white.flac16'
  }]);
  return asP(plugin.listSources('taperssection', 'internetarchive/c/taperssection/show/Phish/19930721'));
}).then(function(resp) {
  var items = resp.navigation.lists[0] && resp.navigation.lists[0].items;
  check(items && items.length === 1 && /Nakamichi CM300/.test(items[0].title),
    'source row uses recording details from description');
  check(items && items.length === 1 && /Orange County Fairgrounds/.test(items[0].album),
    'source row summary uses venue details from description');
  livePhishDoc = {
    creator: 'Phish',
    date: '1993-07-21T00:00:00Z',
    title: 'Phish Live at Orange County Fairgrounds on 1993-07-21',
    description: livePhishDescription,
    identifier: 'ph1993-07-21.white.flac16'
  };
  titleOnlyPhishDoc = {
    creator: 'Phish',
    date: '1993-07-21T00:00:00Z',
    title: 'Phish Live at Orange County Fairgrounds on 1993-07-21',
    identifier: 'phish1993-07-21.sbd'
  };
  check(plugin.venueOf(livePhishDoc) === 'Orange County Fairgrounds, Middletown, NY',
    'venue parser handles Archive descriptions with non-breaking-space separators');
  check(plugin.sourceOf(livePhishDoc) === "Nakamichi CM300's>Sony D5>Sony D5",
    'source parser extracts an inline Master field without the recording credit');

  check(plugin.sourceOf({
    description: 'Phish show\u00a0Source: AKG 461s > Sony D10 > cassette Master > DAT Recorded by: Tape team I recorded this show.'
  }) === 'AKG 461s > Sony D10 > cassette Master > DAT',
    'source parser stops before descriptive recording credits');

  check(plugin.sourceOf({
    source: "AKG 461's > Sony D10pro > Tascam Porta One Recorded by: Scott A. Cohen I recorded this show."
  }) === "AKG 461's > Sony D10pro > Tascam Porta One",
    'source parser trims credits from structured source metadata');

  check(plugin.venueOf({
    creator: 'Phish',
    title: 'Phish Live at Orange County Fairgrounds on 1993-07-21',
    description: 'PHISH<br />Middletown Fairgrounds - Orange County, NY<br />H.O.R.D.E.<br />July 21, 1993<br /><br />Source: AKG 461s > DAT'
  }) === 'Middletown Fairgrounds - Orange County, NY',
    'venue parser accepts a two-part location line from Archive descriptions');

  check(plugin.venueOf({
    creator: 'Phish',
    title: 'Phish Live at Orange County Fairgrounds on 1993-07-21',
    description: 'Phish 07-21-93 Orange County Fairgrounds Middletown, NY H.O.R.D.E Festival. FIX!!!!! Source: FOB Schoeps'
  }) === 'Orange County Fairgrounds',
    'venue parser ignores flattened show-title text before source metadata');

  stubQuery([titleOnlyPhishDoc, livePhishDoc]);
  return asP(plugin.listShows('taperssection', 'internetarchive/c/taperssection/year/Phish/1993'));
}).then(function(resp) {
  var shows = resp.navigation.lists[0] && resp.navigation.lists[0].items;
  check(shows && shows.length === 1 && /Orange County Fairgrounds, Middletown, NY/.test(shows[0].title),
    'show row prefers the richer location found on another recording');

  stubQuery([titleOnlyPhishDoc, livePhishDoc]);
  return asP(plugin.listSources('taperssection', 'internetarchive/c/taperssection/show/Phish/19930721'));
}).then(function(resp) {
  var items = resp.navigation.lists[0] && resp.navigation.lists[0].items;
  check(items && items.some(function(item) { return /Nakamichi CM300/.test(item.title); }),
    'live Archive description format populates source rows');
  check(items && items.length === 2 && /Middletown, NY/.test(items[0].album),
    'source rows prefer the richer show location across recordings');
}).then(function() {
  stubQuery([{
    creator: 'Phish',
    identifier: 'phish1997-11-22.sbd',
    source: 'SBD > DAT',
    date: '1997-11-22T00:00:00Z',
    venue: 'Hampton Coliseum',
    coverage: 'Hampton, VA',
    title: 'Phish Live at Hampton Coliseum on 1997-11-22'
  }]);
  return asP(plugin.listSources('etree', 'internetarchive/c/etree/show/Phish/19971122'));
}).then(function(resp) {
  var items = resp.navigation.lists[0] && resp.navigation.lists[0].items;
  check(items && items.length === 1, 'single recording still lists the source (no auto-skip)');
  check(items && /SBD/i.test(items[0].title),
    'source row title is the source string (got ' + (items && items[0] && items[0].title) + ')');
}).then(function() {
  return asP(plugin.listCollections());
}).then(function(resp) {
  var rootItems = resp.navigation.lists[resp.navigation.lists.length - 1].items;
  var featured = rootItems.slice(0, 2);
  check(featured.map(function(item) { return item.title; }).join('|') ===
    'Phish|King Gizzard & The Lizard Wizard',
    'featured artists appear before collections in configured order');
  check(featured[0].uri === 'internetarchive/c/taperssection/artist/Phish' &&
    featured[0].icon === 'fa fa-user' &&
    featured[1].uri === 'internetarchive/c/etree/artist/King%20Gizzard%20%26%20The%20Lizard%20Wizard',
    'featured artist opens directly in its configured collection');

  featuredArtistsSetting = 'NYCTaper | The Band\ninvalid entry\netree | Phish\nnot-configured | Ignored';
  return asP(plugin.listCollections());
}).then(function(resp) {
  var featured = resp.navigation.lists[resp.navigation.lists.length - 1].items.slice(0, 2);
  check(featured.length === 2 &&
    featured[0].uri === 'internetarchive/c/NYCTaper/artist/The%20Band',
    'custom featured artist mapping is used and names are URI-encoded');
  var originalValidateCollections = plugin.validateCollections;
  plugin.validateCollections = function() {};
  plugin.saveConfig({ featuredArtists: '' });
  plugin.validateCollections = originalValidateCollections;
  check(featuredArtistsSetting === '', 'saveConfig persists the featured artist setting');
  return asP(plugin.listCollections());
}).then(function(resp) {
  var rootItems = resp.navigation.lists[resp.navigation.lists.length - 1].items;
  check(rootItems.every(function(item) { return item.title !== 'Phish'; }),
    'empty featured artists setting hides the shortcuts');
}).then(function() {
  if (fails) {
    console.log('\n' + fails + ' failure(s)');
    process.exit(1);
  }
  console.log('\nall browse-labels checks passed');
}).catch(function(err) {
  console.error(err);
  process.exit(2);
});
