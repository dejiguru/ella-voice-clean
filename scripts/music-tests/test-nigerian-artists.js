#!/usr/bin/env node
/**
 * Test 30 Popular Nigerian Artists on Audius
 * Check which artists have tracks available
 */

const fetch = (...args) => import('node-fetch').then(({ default: f }) => f(...args));

const NIGERIAN_ARTISTS = [
    'Davido', 'Wizkid', 'Burna Boy', 'Asake', 'Tiwa Savage',
    'Yemi Alade', 'Tekno', 'Flavour', 'Phyno', 'Olamide',
    'Runtown', '2Baba', 'Asa', 'Mr Eazi', 'Tems',
    'Omah Lay', 'Fireboy DML', 'Joeboy', 'Rema', 'Ayra Starr',
    'Kizz Daniel', 'Mayorkun', 'Naira Marley', 'Zlatan', 'Bella Shmurda',
    'Ruger', 'Ckay', 'Oxlade', 'Seyi Vibez', 'Adekunle Gold'
];

async function searchAudius(artistName) {
    try {
        const params = new URLSearchParams({
            query: artistName,
            limit: '5'
        });
        
        const response = await fetch(
            'https://api.audius.co/v1/tracks/search?' + params.toString(),
            {
                headers: {
                    'User-Agent': 'EllaBox/1.0',
                    'Accept': 'application/json'
                },
                timeout: 5000
            }
        );
        
        if (!response.ok) {
            return { artist: artistName, tracks: [], error: `HTTP ${response.status}` };
        }
        
        const data = await response.json();
        const tracks = data?.data || [];
        
        return {
            artist: artistName,
            tracks: tracks.slice(0, 5).map(t => ({
                title: t.title,
                artist: t.user?.name || 'Unknown',
                duration: Math.floor(t.duration / 60) + ':' + (t.duration % 60).toString().padStart(2, '0'),
                id: t.id
            }))
        };
        
    } catch (error) {
        return { artist: artistName, tracks: [], error: error.message };
    }
}

async function testAllArtists() {
    console.log('\n╔════════════════════════════════════════════════════════════╗');
    console.log('║  Nigerian Artists Availability Test - Audius Platform     ║');
    console.log('║  Testing 30 Popular Nigerian Artists                      ║');
    console.log('╚════════════════════════════════════════════════════════════╝\n');
    
    const results = [];
    
    for (let i = 0; i < NIGERIAN_ARTISTS.length; i++) {
        const artist = NIGERIAN_ARTISTS[i];
        process.stdout.write(`Testing ${i + 1}/${NIGERIAN_ARTISTS.length}: ${artist}... `);
        
        const result = await searchAudius(artist);
        results.push(result);
        
        if (result.error) {
            console.log(`❌ Error: ${result.error}`);
        } else if (result.tracks.length > 0) {
            console.log(`✓ ${result.tracks.length} tracks found`);
        } else {
            console.log(`✗ No tracks`);
        }
        
        // Small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    
    // Summary
    console.log('\n' + '='.repeat(60));
    console.log('SUMMARY REPORT');
    console.log('='.repeat(60) + '\n');
    
    const available = results.filter(r => r.tracks.length > 0);
    const unavailable = results.filter(r => r.tracks.length === 0 && !r.error);
    const errors = results.filter(r => r.error);
    
    console.log(`✅ AVAILABLE: ${available.length}/${NIGERIAN_ARTISTS.length} artists`);
    console.log(`❌ UNAVAILABLE: ${unavailable.length}/${NIGERIAN_ARTISTS.length} artists`);
    console.log(`⚠️  ERRORS: ${errors.length}/${NIGERIAN_ARTISTS.length} artists\n`);
    
    // Detailed Results
    console.log('\n' + '='.repeat(60));
    console.log('DETAILED RESULTS - ARTISTS WITH TRACKS');
    console.log('='.repeat(60) + '\n');
    
    available.forEach((result, index) => {
        console.log(`${index + 1}. ${result.artist} (${result.tracks.length} tracks)`);
        console.log('   ' + '-'.repeat(50));
        result.tracks.forEach((track, i) => {
            console.log(`   ${i + 1}. "${track.title}"`);
            console.log(`      By: ${track.artist} | Duration: ${track.duration}`);
        });
        console.log('');
    });
    
    if (unavailable.length > 0) {
        console.log('\n' + '='.repeat(60));
        console.log('ARTISTS WITHOUT TRACKS');
        console.log('='.repeat(60) + '\n');
        unavailable.forEach((result, index) => {
            console.log(`${index + 1}. ${result.artist}`);
        });
    }
    
    // Generate JSON report
    const report = {
        testDate: new Date().toISOString(),
        totalArtists: NIGERIAN_ARTISTS.length,
        availableCount: available.length,
        unavailableCount: unavailable.length,
        errorCount: errors.length,
        artists: results
    };
    
    const fs = require('fs');
    fs.writeFileSync('nigerian-artists-report.json', JSON.stringify(report, null, 2));
    console.log('\n✓ Full report saved to: nigerian-artists-report.json\n');
}

testAllArtists().catch(error => {
    console.error('\n✗ Test suite failed:', error);
    process.exit(1);
});
