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
var homeStateSetting = '';
plugin.config = {
  get: function(k, d) {
    if (k === 'collections') return 'etree, NYCTaper, taperssection';
    if (k === 'resultsLimit') return 100;
    if (k === 'artistIndexThreshold') return 4000;
    if (k === 'featuredArtists' && featuredArtistsSetting !== undefined) return featuredArtistsSetting;
    if (k === 'homeState') return homeStateSetting;
    return d;
  },
  set: function(k, value) {
    if (k === 'featuredArtists') featuredArtistsSetting = value;
    if (k === 'homeState') homeStateSetting = value;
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

var dayQueries = plugin.buildOnThisDayQueries('12-23', ['taperssection', 'etree'], 2026);
check(dayQueries.length === 13 &&
  dayQueries[0].indexOf('date:1900-12-23T00:00:00Z') !== -1 &&
  dayQueries[dayQueries.length - 1].indexOf('date:2026-12-23T00:00:00Z') !== -1 &&
  dayQueries.every(function(query) { return (query.match(/date:/g) || []).length <= 10; }),
  'On This Day queries the full date range in supported decade-sized requests');

var ratedFixtures = [
  { showDate: '1999-12-31', venue: 'Big Cypress', rating: 4.838, ratingLabel: '4.838' },
  { showDate: '1997-11-22', venue: 'Hampton Coliseum', rating: 4.802, ratingLabel: '4.802' },
  { showDate: '1995-12-31', venue: "Madison Square Garden", rating: 4.792, ratingLabel: '4.792' }
];
var manyRatedFixtures = [];
for (var ratedIndex = 0; ratedIndex < 26; ratedIndex++) {
  manyRatedFixtures.push(ratedFixtures[ratedIndex % ratedFixtures.length]);
}
var ratedQueries = plugin.buildTopRatedQueries(manyRatedFixtures, 'taperssection');
check(ratedQueries.length === 2 &&
  (ratedQueries[0].match(/date:/g) || []).length === 25 &&
  (ratedQueries[1].match(/date:/g) || []).length === 1,
  'top-rated lookup splits ranked dates into bounded Archive searches');
var deadRatedQueries = plugin.buildTopRatedQueries(
  [{ showDate: '1972-08-27' }], 'etree', 'Grateful Dead');
check(deadRatedQueries[0].indexOf('creator:"Grateful Dead"') !== -1,
  'ranked Archive queries target the selected artist');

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
  check(titles.every(function(t) { return !/SBD|DAT|AUD|Matrix/i.test(t); }),
    'show rows keep recording details out of the title (got ' + JSON.stringify(titles) + ')');
  check(titles.some(function(t) { return /\[1 source\]/.test(t); }),
    'show row displays a recording count (got ' + JSON.stringify(titles) + ')');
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
  var parsedLocation = plugin.showLocationOf(sparseDoc);
  check(parsedLocation.venue === 'Orange County Fairgrounds' &&
    parsedLocation.city === 'Middletown, NY',
    'show location separates venue from city and state when coverage is absent');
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
  check(items.length === 1 && /Orange County Fairgrounds \(Middletown, NY\)/.test(items[0].title),
    'Phish show row uses venue details from description');
  check(items.length === 1 && /\[1 source\]/.test(items[0].title) &&
    !/Nakamichi CM300/.test(items[0].title),
    'Phish show row is concise and shows its recording count');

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
  check(shows && shows.length === 1 &&
    /Orange County Fairgrounds \(Middletown, NY\)/.test(shows[0].title) &&
    /\[2 sources\]/.test(shows[0].title),
    'show row prefers richer location and counts multiple recordings');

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
  var ratingsHtml = '<script>PhishNet.State = {"top_rated_shows_data":' +
    JSON.stringify(ratedFixtures) + '};</script>';
  var archiveCalls = 0;
  var archiveCommand = '';
  plugin.discoveryCache = {};
  plugin.runQuery = function(cmd, defer, context, onSuccess) {
    if (context === 'Phish.net ratings') {
      onSuccess(ratingsHtml);
      return;
    }
    archiveCalls++;
    archiveCommand = cmd;
    onSuccess(JSON.stringify({
      items: [{
        collection: ['taperssection'],
        identifier: 'phish1999-12-31.one',
        creator: 'Phish',
        date: '1999-12-31T00:00:00Z',
        venue: 'Big Cypress Seminole Indian Reservation',
        coverage: 'Big Cypress, FL'
      }, {
        collection: ['taperssection'],
        identifier: 'phish1995-12-31.one',
        creator: 'Phish',
        date: '1995-12-31T00:00:00Z',
        venue: 'Madison Square Garden',
        coverage: 'New York, NY'
      }, {
        collection: ['taperssection'],
        identifier: 'phish1995-12-31.two',
        creator: 'Phish',
        date: '1995-12-31T00:00:00Z',
        venue: 'Madison Square Garden',
        coverage: 'New York, NY'
      }],
      cursor: null
    }));
  };
  return asP(plugin.handleBrowseUri('internetarchive/top-rated-phish')).then(function(resp) {
    var items = resp.navigation.lists[0].items;
    check(items.length === 2 && items[0].title.indexOf('#1 • Dec 31, 1999') === 0 &&
      items[1].title.indexOf('#3 • Dec 31, 1995') === 0,
      'top-rated Phish rows preserve Phish.net ranking while skipping unavailable Archive shows');
    check(items[0].uri === 'internetarchive/c/taperssection/show/Phish/19991231' &&
      items[1].uri === 'internetarchive/c/taperssection/show/Phish/19951231',
      'ranked shows open their matching Archive show/source list');
    check(/\[2 sources\]/.test(items[1].title) && /Rating 4\.792/.test(items[1].title),
      'ranked show title includes recording count and Phish.net score');
    check(archiveCalls === 1, 'top-rated dates are grouped into one Archive query');
    check(archiveCommand.indexOf('collection%3Ataperssection') !== -1 &&
      archiveCommand.indexOf('date%3A1999-12-31T00%3A00%3A00Z') !== -1,
      'top-rated lookup searches Phish dates in its configured Archive collection');
  });
}).then(function() {
  plugin.discoveryCache = {};
  var deadArchiveCalls = 0;
  plugin.runQuery = function(cmd, defer, context, onSuccess) {
    deadArchiveCalls++;
    onSuccess(JSON.stringify({
      items: [{
        collection: ['etree'],
        identifier: 'gd1977-05-08.sbd',
        creator: 'Grateful Dead',
        date: '1977-05-08T00:00:00Z',
        venue: 'Barton Hall',
        coverage: 'Ithaca, NY'
      }, {
        collection: ['etree'],
        identifier: 'gd1972-08-27.sbd',
        creator: 'Grateful Dead',
        date: '1972-08-27T00:00:00Z',
        venue: 'Old Renaissance Faire Grounds',
        coverage: 'Veneta, OR'
      }],
      cursor: null
    }));
  };
  return asP(plugin.handleBrowseUri('internetarchive/top-rated-grateful-dead')).then(function(resp) {
    var items = resp.navigation.lists[0].items;
    check(items.length === 2 &&
      items[0].title.indexOf('#1 • Aug 27, 1972') === 0 &&
      items[1].title.indexOf('#2 • May 8, 1977') === 0,
      'Grateful Dead ranked rows preserve the supplied top-50 order');
    check(items[0].uri === 'internetarchive/c/etree/show/Grateful%20Dead/19720827' &&
      /Rating 96\.2/.test(items[0].title) &&
      /Rating 82\.8/.test(items[1].title),
      'Grateful Dead ranked rows show scores and link to matching Archive shows');
    check(deadArchiveCalls === 2,
      'Grateful Dead top-50 dates are fetched in two bounded Archive searches');
  });
}).then(function() {
  var calls = [];
  plugin.runQuery = function(cmd, defer, context, onSuccess) {
    calls.push(cmd);
    if (cmd.indexOf('cursor=') !== -1) {
      onSuccess(JSON.stringify({ items: [{ identifier: 'second' }], cursor: null }));
    } else {
      onSuccess(JSON.stringify({ items: [{ identifier: 'first' }], cursor: 'next-page' }));
    }
  };
  return asP(plugin.fetchAllSearchDocs('collection:etree', 'scrape test')).then(function(docs) {
    check(docs.length === 2 && docs[0].identifier === 'first' && docs[1].identifier === 'second',
      'discovery searches follow Archive cursor pagination');
    check(calls.length === 2 && calls[1].indexOf('cursor=next-page') !== -1,
      'discovery pagination sends the returned cursor');
  });
}).then(function() {
  var calls = 0;
  plugin.discoveryCache = {};
  plugin.runQuery = function(cmd, defer, context, onSuccess) {
    calls++;
    onSuccess(JSON.stringify({ items: [], cursor: null }));
  };
  return asP(plugin.listOnThisDay()).then(function(resp) {
    check(calls === 13 && resp.navigation.lists[0].items.length === 0,
      'On This Day fetches all decade chunks and returns an empty list cleanly');
  });
}).then(function() {
  return asP(plugin.listRegions());
}).then(function(resp) {
  var regions = resp.navigation.lists[0].items;
  check(regions.length === 4 && regions.some(function(item) { return item.title === 'Midwest'; }),
    'regional browser starts with US regions');
  return asP(plugin.listRegionStates('internetarchive/region/midwest'));
}).then(function(resp) {
  var states = resp.navigation.lists[0].items;
  check(states.some(function(item) {
    return item.title === 'Wisconsin' && item.uri === 'internetarchive/geo/WI';
  }), 'regional browser includes state folders');

  var geography = [
    {
      collection: ['etree'],
      identifier: 'phish1997-08-16',
      creator: 'Phish',
      date: '1997-08-16T00:00:00Z',
      venue: 'Red Rocks Amphitheatre',
      coverage: 'Morrison, CO'
    },
    {
      collection: ['etree'],
      identifier: 'band1997-08-17',
      creator: 'Another Band',
      date: '1997-08-17T00:00:00Z',
      venue: 'Red Rocks Amphitheatre',
      coverage: 'Morrison, CO'
    }
  ];
  plugin.discoveryCache = {};
  plugin.runQuery = function(cmd, defer, context, onSuccess) {
    onSuccess(JSON.stringify({ items: geography, cursor: null }));
  };
  return asP(plugin.listGeoLocation('internetarchive/geo/CO')).then(function(cities) {
    check(cities.navigation.lists[0].items.length === 1 &&
      cities.navigation.lists[0].items[0].title === 'Morrison',
      'state browser groups shows by city');
    return asP(plugin.listGeoLocation('internetarchive/geo/CO/Morrison'));
  }).then(function(venues) {
    check(venues.navigation.lists[0].items.length === 1 &&
      venues.navigation.lists[0].items[0].title === 'Red Rocks Amphitheatre',
      'city browser groups shows by venue');
    featuredArtistsSetting = 'etree | Phish';
    return asP(plugin.handleBrowseUri(
      'internetarchive/favorite-geo/CO/Morrison/Red%20Rocks%20Amphitheatre'));
  }).then(function(favoriteShows) {
    var favoriteShowItems = favoriteShows.navigation.lists[0].items.filter(function(item) {
      return item.artist;
    });
    check(favoriteShowItems.length === 1 && favoriteShowItems[0].artist === 'Phish',
      'favorite-artist regional view filters venue shows to configured artists');
    featuredArtistsSetting = undefined;
    return asP(plugin.listGeoLocation(
      'internetarchive/geo/CO/Morrison/Red%20Rocks%20Amphitheatre'));
  }).then(function(shows) {
    var items = shows.navigation.lists[0].items;
    check(items.some(function(item) {
      return item.icon === 'fa fa-user' && item.title === 'Phish';
    }) && items.some(function(item) {
      return item.icon === 'fa fa-user' && item.title === 'Another Band';
    }), 'venue browser explicitly lists artists separately from their show rows');
    check(items.filter(function(item) { return item.icon === 'fa fa-music'; }).length >= 2,
      'venue browser keeps the existing show list');
    var phishFolder = items.filter(function(item) {
      return item.icon === 'fa fa-user' && item.title === 'Phish';
    })[0];
    return asP(plugin.handleBrowseUri(phishFolder.uri));
  }).then(function(artistShows) {
    var items = artistShows.navigation.lists[0].items;
    check(items.length === 1 && items[0].artist === 'Phish',
      "venue artist shortcut opens only that artist's shows");
  });
}).then(function() {
  var showItems = plugin.discoveryShowItems([{
    collection: ['etree'],
    identifier: 'test-show-1',
    creator: 'Phish',
    date: '1997-08-16T00:00:00Z',
    venue: 'Red Rocks Amphitheatre',
    coverage: 'Morrison, CO'
  }, {
    collection: ['etree'],
    identifier: 'test-show-2',
    creator: 'Phish',
    date: '1997-08-16T00:00:00Z',
    venue: 'Red Rocks Amphitheatre',
    coverage: 'Morrison, CO'
  }]);
  check(showItems.length === 1 &&
    showItems[0].title === 'Aug 16, 1997 • Red Rocks Amphitheatre (Morrison, CO) [2 sources]' &&
    showItems[0].uri === 'internetarchive/c/etree/show/Phish/19970816',
    'discovery show labels are concise, count recordings, and open the source list');
}).then(function() {
  return asP(plugin.listLegendaryVenues());
}).then(function(resp) {
  var venues = resp.navigation.lists[0].items;
  check(venues.length === 5 && venues.some(function(item) {
    return item.title === 'Alpine Valley Music Theatre';
  }), 'legendary venue shortcuts include the configured classics');
  plugin.discoveryCache = {};
  plugin.runQuery = function(cmd, defer, context, onSuccess) {
    onSuccess(JSON.stringify({
      items: [{
        collection: ['etree'],
        identifier: 'gd1987-09-18',
        creator: 'Grateful Dead',
        date: '1987-09-18T00:00:00Z',
        venue: 'Madison Square Garden',
        coverage: 'New York, NY'
      }],
      cursor: null
    }));
  };
  return asP(plugin.listLegendaryVenueShows(
    'internetarchive/venue/Madison%20Square%20Garden'));
}).then(function(resp) {
  var shows = resp.navigation.lists[0].items;
  check(shows.length === 1 && shows[0].artist === 'Grateful Dead' &&
    /Madison Square Garden/.test(shows[0].title),
    'legendary venue folder surfaces the artists who played there');
  var originalValidateCollections = plugin.validateCollections;
  plugin.validateCollections = function() {};
  plugin.saveConfig({ homeState: 'wi' });
  check(homeStateSetting === 'WI', 'home state setting normalizes to a state code');
  plugin.saveConfig({ homeState: 'ZZ' });
  plugin.validateCollections = originalValidateCollections;
  check(homeStateSetting === 'WI', 'invalid home state is rejected without replacing the saved value');
  return asP(plugin.listCollections());
}).then(function(resp) {
  var rootItems = resp.navigation.lists[resp.navigation.lists.length - 1].items;
  check(rootItems.some(function(item) {
    return item.title === 'Nearby Shows (WI)' && item.uri === 'internetarchive/geo/WI';
  }), 'configured home state adds a nearby-show shortcut');
  check(rootItems.some(function(item) {
    return item.title === 'Favorite Artists by Region';
  }), 'first page offers regional browsing filtered to configured favorite artists');
  return asP(plugin.handleBrowseUri('internetarchive/favorite-regions'));
}).then(function(resp) {
  var regions = resp.navigation.lists[0].items;
  check(regions.some(function(item) {
    return item.title === 'Midwest' &&
      item.uri === 'internetarchive/favorite-region/midwest';
  }), 'favorite-artist regional browse offers region folders');
  return asP(plugin.handleBrowseUri('internetarchive/favorite-region/midwest'));
}).then(function(resp) {
  var states = resp.navigation.lists[0].items;
  check(states.some(function(item) {
    return item.title === 'Wisconsin' &&
      item.uri === 'internetarchive/favorite-geo/WI';
  }), 'favorite-artist regional browse links regions to filtered states');
  return asP(plugin.listCollections());
}).then(function(resp) {
  var rootItems = resp.navigation.lists[resp.navigation.lists.length - 1].items;
  var featured = rootItems.slice(0, 2);
  check(featured.map(function(item) { return item.title; }).join('|') ===
    'Phish|King Gizzard & The Lizard Wizard',
    'featured artists appear before collections in configured order');
  var favoriteNames = rootItems.slice(0, 5).map(function(item) { return item.title; });
  check(['Grateful Dead', 'Goose', 'Billy Strings'].every(function(name) {
    return favoriteNames.indexOf(name) !== -1;
  }), 'default featured artists include Grateful Dead, Goose, and Billy Strings');
  var phishRated = rootItems.filter(function(item) { return item.title === 'Top Rated Phish Shows'; })[0];
  check(phishRated && phishRated.uri === 'internetarchive/top-rated-phish',
    'top-rated Phish shortcut appears on the first page');
  var deadRated = rootItems.filter(function(item) {
    return item.title === 'Top Rated Grateful Dead Shows';
  })[0];
  check(deadRated && deadRated.uri === 'internetarchive/top-rated-grateful-dead',
    'top-rated Grateful Dead shortcut appears on the first page');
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
