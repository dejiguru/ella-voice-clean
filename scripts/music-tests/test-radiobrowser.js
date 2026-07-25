#!/usr/bin/env node
/**
 * Test Radio Browser API Integration
 * Tests searching for Nigerian/African music stations
 */

const fetch = (...args) => import('node-fetch').then(({ default: f }) => f(...args));

async function searchRadioBrowserStations(query, countryCode = null, limit = 10) {
    try {
        const searchQuery = String(query || "").toLowerCase().trim();
        console.log(`\n[Test] Searching for: "${searchQuery}" ${countryCode ? `in ${countryCode}` : '(global)'}`);
        
        const apiHost = "de1.api.radio-browser.info";
        
        const params = new URLSearchParams({
            name: searchQuery,
            tag: searchQuery,
            tagList: searchQuery,
            limit: String(limit),
            hidebroken: 'true',
            order: 'clickcount',
            reverse: 'true'
        });
        
        if (countryCode) {
            params.append('countrycode', countryCode.toUpperCase());
        }
        
        const response = await fetch(
            `https://${apiHost}/json/stations/search?${params.toString()}`,
            {
                headers: {
                    'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                    'Accept': 'application/json'
                }
            }
        );
        
        if (!response.ok) {
            throw new Error(`RadioBrowser API error: ${response.status}`);
        }
        
        const stations = await response.json();
        return Array.isArray(stations) ? stations.filter(s => 
            s && s.url_resolved && s.lastcheckok === 1
        ) : [];
        
    } catch (error) {
        console.error(`[Test] Search failed: ${error.message}`);
        return [];
    }
}

async function testNigerianMusic() {
    console.log('\n========================================');
    console.log('TEST 1: Nigerian Afrobeats Stations');
    console.log('========================================');
    
    let stations = await searchRadioBrowserStations('afrobeats', 'NG', 10);
    console.log(`✓ Found ${stations.length} Afrobeats stations in Nigeria`);
    
    if (stations.length > 0) {
        console.log('\nTop 3 Nigerian Afrobeats Stations:');
        stations.slice(0, 3).forEach((s, i) => {
            console.log(`  ${i + 1}. ${s.name}`);
            console.log(`     URL: ${s.url_resolved}`);
            console.log(`     Tags: ${s.tags}`);
            console.log(`     Country: ${s.country || 'N/A'}`);
            console.log(`     Codec: ${s.codec}, Bitrate: ${s.bitrate}kbps`);
        });
    }
    
    console.log('\n========================================');
    console.log('TEST 2: Global Afrobeats Stations');
    console.log('========================================');
    
    stations = await searchRadioBrowserStations('afrobeats', null, 10);
    console.log(`✓ Found ${stations.length} Afrobeats stations globally`);
    
    if (stations.length > 0) {
        console.log('\nTop 5 Global Afrobeats Stations:');
        stations.slice(0, 5).forEach((s, i) => {
            console.log(`  ${i + 1}. ${s.name} (${s.country || 'Unknown'})`);
            console.log(`     URL: ${s.url_resolved}`);
        });
    }
}

async function testAfricanMusic() {
    console.log('\n========================================');
    console.log('TEST 3: African Music Stations');
    console.log('========================================');
    
    const stations = await searchRadioBrowserStations('african music', null, 10);
    console.log(`✓ Found ${stations.length} African music stations`);
    
    if (stations.length > 0) {
        console.log('\nTop 5 African Music Stations:');
        stations.slice(0, 5).forEach((s, i) => {
            console.log(`  ${i + 1}. ${s.name} (${s.country || 'Unknown'})`);
            console.log(`     Tags: ${s.tags}`);
        });
    }
}

async function testGenericGenres() {
    console.log('\n========================================');
    console.log('TEST 4: Generic Genres (lofi, jazz)');
    console.log('========================================');
    
    const lofi = await searchRadioBrowserStations('lofi', null, 5);
    console.log(`✓ Found ${lofi.length} lofi stations`);
    if (lofi.length > 0) {
        console.log(`  Example: ${lofi[0].name} - ${lofi[0].url_resolved}`);
    }
    
    const jazz = await searchRadioBrowserStations('jazz', null, 5);
    console.log(`✓ Found ${jazz.length} jazz stations`);
    if (jazz.length > 0) {
        console.log(`  Example: ${jazz[0].name} - ${jazz[0].url_resolved}`);
    }
}

async function testStreamPlayback() {
    console.log('\n========================================');
    console.log('TEST 5: Stream Playback Test');
    console.log('========================================');
    
    const stations = await searchRadioBrowserStations('afrobeats', null, 3);
    
    if (stations.length > 0) {
        const station = stations[0];
        console.log(`\nTesting stream: ${station.name}`);
        console.log(`URL: ${station.url_resolved}`);
        
        try {
            const response = await fetch(station.url_resolved, {
                method: 'HEAD',
                headers: {
                    'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                    'Accept': 'audio/*,*/*'
                }
            });
            
            if (response.ok) {
                console.log(`✓ Stream is accessible!`);
                console.log(`  Content-Type: ${response.headers.get('content-type')}`);
                console.log(`  Server: ${response.headers.get('server') || 'N/A'}`);
            } else {
                console.log(`✗ Stream returned ${response.status}`);
            }
        } catch (error) {
            console.log(`✗ Stream test failed: ${error.message}`);
        }
    } else {
        console.log('✗ No stations found to test');
    }
}

async function runAllTests() {
    console.log('\n╔════════════════════════════════════════╗');
    console.log('║  Radio Browser API Test Suite         ║');
    console.log('║  African/Nigerian Music Integration   ║');
    console.log('╚════════════════════════════════════════╝');
    
    try {
        await testNigerianMusic();
        await testAfricanMusic();
        await testGenericGenres();
        await testStreamPlayback();
        
        console.log('\n========================================');
        console.log('✓ All Tests Complete!');
        console.log('========================================\n');
        
    } catch (error) {
        console.error('\n✗ Test suite failed:', error);
        process.exit(1);
    }
}

runAllTests();
