#!/usr/bin/env node
/**
 * Test Audius and Jamendo Music APIs
 * Tests Nigerian/African artist search and streaming
 */

const fetch = (...args) => import('node-fetch').then(({ default: f }) => f(...args));

const AUDIUS_API_HOST = "https://api.audius.co";
const JAMENDO_CLIENT_ID = "709fa152"; // Test client ID

async function testAudiusSearch(query) {
    try {
        console.log(`\n[Audius] Searching for: "${query}"`);
        
        const params = new URLSearchParams({
            query: query,
            limit: '5'
        });
        
        const response = await fetch(
            `${AUDIUS_API_HOST}/v1/tracks/search?${params.toString()}`,
            {
                headers: {
                    'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                    'Accept': 'application/json'
                }
            }
        );
        
        if (!response.ok) {
            throw new Error(`Audius API error: ${response.status}`);
        }
        
        const data = await response.json();
        const tracks = data?.data || [];
        
        console.log(`✓ Found ${tracks.length} tracks on Audius`);
        
        if (tracks.length > 0) {
            console.log('\nTop 3 Tracks:');
            tracks.slice(0, 3).forEach((t, i) => {
                console.log(`  ${i + 1}. "${t.title}" by ${t.user?.name || 'Unknown'}`);
                console.log(`     ID: ${t.id}`);
                console.log(`     Genre: ${t.genre || 'N/A'}`);
                console.log(`     Duration: ${Math.floor(t.duration / 60)}:${(t.duration % 60).toString().padStart(2, '0')}`);
                console.log(`     Stream URL: ${AUDIUS_API_HOST}/v1/tracks/${t.id}/stream`);
            });
            
            return tracks[0];
        }
        
        return null;
        
    } catch (error) {
        console.error(`✗ Audius search failed: ${error.message}`);
        return null;
    }
}

async function testAudiusStream(trackId) {
    try {
        const streamUrl = `${AUDIUS_API_HOST}/v1/tracks/${trackId}/stream`;
        console.log(`\n[Audius] Testing stream: ${streamUrl}`);
        
        const response = await fetch(streamUrl, {
            method: 'HEAD',
            headers: {
                'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                'Accept': 'audio/*,*/*'
            }
        });
        
        if (response.ok) {
            console.log(`✓ Stream is accessible!`);
            console.log(`  Content-Type: ${response.headers.get('content-type')}`);
            console.log(`  Content-Length: ${response.headers.get('content-length') || 'N/A'}`);
            return true;
        } else {
            console.log(`✗ Stream returned ${response.status}`);
            return false;
        }
    } catch (error) {
        console.log(`✗ Stream test failed: ${error.message}`);
        return false;
    }
}

async function testJamendoSearch(query) {
    try {
        console.log(`\n[Jamendo] Searching for: "${query}"`);
        
        const params = new URLSearchParams({
            client_id: JAMENDO_CLIENT_ID,
            format: 'json',
            limit: '5',
            search: query,
            include: 'musicinfo',
            audioformat: 'mp32'
        });
        
        const response = await fetch(
            `https://api.jamendo.com/v3.0/tracks/?${params.toString()}`,
            {
                headers: {
                    'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                    'Accept': 'application/json'
                }
            }
        );
        
        if (!response.ok) {
            throw new Error(`Jamendo API error: ${response.status}`);
        }
        
        const data = await response.json();
        const tracks = data?.results || [];
        
        // Filter streamable tracks
        const streamable = tracks.filter(t => t.audiodownload_allowed !== false);
        
        console.log(`✓ Found ${tracks.length} tracks on Jamendo (${streamable.length} streamable)`);
        
        if (streamable.length > 0) {
            console.log('\nTop 3 Streamable Tracks:');
            streamable.slice(0, 3).forEach((t, i) => {
                console.log(`  ${i + 1}. "${t.name}" by ${t.artist_name || 'Unknown'}`);
                console.log(`     ID: ${t.id}`);
                console.log(`     Album: ${t.album_name || 'N/A'}`);
                console.log(`     Duration: ${Math.floor(t.duration / 60)}:${(t.duration % 60).toString().padStart(2, '0')}`);
                console.log(`     Genre: ${t.musicinfo?.tags?.genres?.join(', ') || 'N/A'}`);
            });
            
            return streamable[0];
        }
        
        return null;
        
    } catch (error) {
        console.error(`✗ Jamendo search failed: ${error.message}`);
        return null;
    }
}

async function testJamendoStream(trackId) {
    try {
        const params = new URLSearchParams({
            client_id: JAMENDO_CLIENT_ID,
            action: 'stream',
            id: String(trackId),
            audioformat: 'mp32'
        });
        
        const streamUrl = `https://api.jamendo.com/v3.0/tracks/file?${params.toString()}`;
        console.log(`\n[Jamendo] Testing stream: ${streamUrl}`);
        
        const response = await fetch(streamUrl, {
            method: 'HEAD',
            headers: {
                'User-Agent': 'EllaBox/1.0 (Health Companion Robot)',
                'Accept': 'audio/*,*/*'
            }
        });
        
        if (response.ok) {
            console.log(`✓ Stream is accessible!`);
            console.log(`  Content-Type: ${response.headers.get('content-type')}`);
            console.log(`  Content-Length: ${response.headers.get('content-length') || 'N/A'}`);
            return true;
        } else {
            console.log(`✗ Stream returned ${response.status}`);
            return false;
        }
    } catch (error) {
        console.log(`✗ Stream test failed: ${error.message}`);
        return false;
    }
}

async function runTests() {
    console.log('\n╔════════════════════════════════════════╗');
    console.log('║  Audius + Jamendo Test Suite          ║');
    console.log('║  African/Nigerian Music Search        ║');
    console.log('╚════════════════════════════════════════╝');
    
    // Test 1: Audius with Nigerian artist
    console.log('\n========================================');
    console.log('TEST 1: Audius - Nigerian Artist (Davido)');
    console.log('========================================');
    
    let track = await testAudiusSearch('davido');
    if (track) {
        await testAudiusStream(track.id);
    }
    
    // Test 2: Audius with Afrobeats genre
    console.log('\n========================================');
    console.log('TEST 2: Audius - Afrobeats Genre');
    console.log('========================================');
    
    track = await testAudiusSearch('afrobeats');
    if (track) {
        await testAudiusStream(track.id);
    }
    
    // Test 3: Audius with another Nigerian artist
    console.log('\n========================================');
    console.log('TEST 3: Audius - Wizkid');
    console.log('========================================');
    
    track = await testAudiusSearch('wizkid');
    
    // Test 4: Jamendo with African music
    console.log('\n========================================');
    console.log('TEST 4: Jamendo - African Music');
    console.log('========================================');
    
    track = await testJamendoSearch('african music');
    if (track) {
        await testJamendoStream(track.id);
    }
    
    // Test 5: Jamendo with generic genre
    console.log('\n========================================');
    console.log('TEST 5: Jamendo - Lofi');
    console.log('========================================');
    
    track = await testJamendoSearch('lofi');
    if (track) {
        await testJamendoStream(track.id);
    }
    
    // Test 6: Jamendo with jazz
    console.log('\n========================================');
    console.log('TEST 6: Jamendo - Jazz');
    console.log('========================================');
    
    track = await testJamendoSearch('jazz');
    if (track) {
        await testJamendoStream(track.id);
    }
    
    console.log('\n========================================');
    console.log('✓ All Tests Complete!');
    console.log('========================================');
    console.log('\nSUMMARY:');
    console.log('- Audius: No API key needed, great for artists');
    console.log('- Jamendo: Free API key, great for genres');
    console.log('- Both provide direct MP3 streaming');
    console.log('- Perfect for Nigerian/African music!\n');
}

runTests().catch(error => {
    console.error('\n✗ Test suite failed:', error);
    process.exit(1);
});
