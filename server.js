const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();
const PORT = 3001;

// Serve static files from 'public' directory (the player app)
app.use(express.static(path.join(__dirname, 'public')));

// Serve static files from 'resource' directory (the slides)
app.use('/resource', express.static(path.join(__dirname, 'resource')));

// API to list available slides
app.get('/api/slides', (req, res) => {
    const resourceDir = path.join(__dirname, 'resource');

    function getFiles(dir, fileList = [], relativePath = '') {
        const files = fs.readdirSync(dir);
        files.forEach(file => {
            const filePath = path.join(dir, file);
            const stat = fs.statSync(filePath);
            if (stat.isDirectory()) {
                getFiles(filePath, fileList, path.join(relativePath, file));
            } else {
                if (path.extname(file).toLowerCase() === '.html') {
                    fileList.push(path.join(relativePath, file));
                }
            }
        });
        return fileList;
    }

    try {
        const slides = getFiles(resourceDir);
        res.json(slides);
    } catch (err) {
        console.error('Error scanning resources:', err);
        res.status(500).json({ error: 'Failed to scan resources' });
    }
});

// --- Timetable Logic ---

async function getTimetableData() {
    const urls = [
        "https://ekitan.com/timetable/railway/line-station/149-124/d1?view=list", // JR茨木 米原方面
        "https://ekitan.com/timetable/railway/line-station/149-124/d2?view=list", // JR茨木 神戸方面
        "https://ekitan.com/timetable/railway/line-station/347-8/d1?view=list",   // 阪急南茨木 大阪梅田方面
        "https://ekitan.com/timetable/railway/line-station/347-8/d2?view=list",   // 阪急南茨木 京都河原町方面
        "https://ekitan.com/timetable/railway/line-station/322-8/d1?view=list",   // 大阪モノレール南茨木 大阪空港方面
        "https://ekitan.com/timetable/railway/line-station/322-8/d2?view=list"    // 大阪モノレール南茨木 門真市方面
    ];

    const now = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tokyo' }).replace(':', '');

    const results = await Promise.all(urls.map(async (url, index) => {
        try {
            const response = await fetch(url, {
                headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
            });
            const html = await response.text();

            // Find active tab content
            const match = html.match(/<div class="tab-content-inner ek-search-result active">([\s\S]+?)<div class="search-result-footer">/);
            if (!match) return [];

            const contentHtml = match[1];
            const regex = /<span class="dep-time".*?>(\d{2}:\d{2})<\/span>[\s\S]*?<span class="train-type.*?>([^<]+)<\/span>[\s\S]*?<span class="destination.*?>([^<]+)<\/span>/g;

            const trains = [];
            let m;
            while ((m = regex.exec(contentHtml)) !== null) {
                trains.push({
                    時刻: m[1],
                    種類: m[2],
                    行き先: m[3].replace("行き", "")
                });
            }
            return trains;
        } catch (error) {
            console.error(`Error fetching timetable for index ${index}:`, error);
            return [];
        }
    }));

    const output = [];
    for (let i = 0; i < results.length; i++) {
        const trains = results[i];
        const timeList = trains.map(t => t.時刻.replace(':', ''));

        // Look ahead 6 mins for JR (index 0, 1), 8 mins for others
        const lookAhead = i < 2 ? 6 : 8;
        const targetTime = addMinutesToHHmm(now, lookAhead);

        const nextIndexes = findTop3ClosestIndexesAfter(timeList, targetTime);
        const nextTrains = nextIndexes.map(idx => trains[idx]);
        output.push(nextTrains);
    }
    return output;
}

async function getStatusData() {
    const urls = [
        'https://ekitan.com/transit/train-status/line/90400', // JR京都線
        'https://ekitan.com/transit/train-status/line/19500', // 阪急京都本線
        'https://ekitan.com/transit/train-status/line/22000'  // 大阪モノレール
    ];

    const results = await Promise.all(urls.map(async (url) => {
        try {
            const response = await fetch(url, {
                headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
            });
            const html = await response.text();

            const statusInfo = [];

            // Status
            const normalMatch = html.match(/<span\s+class="icon-base-25\s+icon-has-status">([^<]+)<\/span>/);
            if (normalMatch && normalMatch[1]) {
                statusInfo.push(normalMatch[1].trim());
            }

            // Info
            const infoMatch = html.match(/<p class="train-status-updatetime">[^<]+<\/p>\s*<p>([^<]+)<\/p>/);
            if (infoMatch && infoMatch[1]) {
                statusInfo.push(infoMatch[1].trim());
            }

            return statusInfo;
        } catch (error) {
            console.error('Error fetching status:', error);
            return ['取得失敗'];
        }
    }));
    return results;
}

function addMinutesToHHmm(timeStr, minutesToAdd) {
    const hours = parseInt(timeStr.slice(0, 2), 10);
    const minutes = parseInt(timeStr.slice(2, 4), 10);
    const date = new Date();
    date.setHours(hours);
    date.setMinutes(minutes + minutesToAdd);
    const newHours = date.getHours().toString().padStart(2, "0");
    const newMinutes = date.getMinutes().toString().padStart(2, "0");
    return newHours + newMinutes;
}

function findTop3ClosestIndexesAfter(timeList, targetTime) {
    const targetHour = parseInt(targetTime.slice(0, 2), 10);
    const targetMinute = parseInt(targetTime.slice(2, 4), 10);
    const targetTimeInMinutes = targetHour * 60 + targetMinute;

    const indexed = timeList.map((t, i) => {
        let currentHour = parseInt(t.slice(0, 2), 10);
        let currentMinute = parseInt(t.slice(2, 4), 10);
        let currentTimeInMinutes = currentHour * 60 + currentMinute;

        if (currentTimeInMinutes < targetTimeInMinutes && targetHour >= 20 && currentHour < 4) {
            currentTimeInMinutes += (24 * 60);
        }
        return { time: currentTimeInMinutes, index: i };
    }).filter(item => item.time >= targetTimeInMinutes);

    indexed.sort((a, b) => a.time - b.time);
    return indexed.slice(0, 3).map(item => item.index);
}

const cheerio = require('cheerio');

// ... (existing code)

app.get('/api/timetable', async (req, res) => {
    try {
        const [timetableData, statusData] = await Promise.all([
            getTimetableData(),
            getStatusData()
        ]);
        res.json({ timetableData, statusData });
    } catch (error) {
        console.error('Error getting timetable data:', error);
        res.status(500).json({ error: 'Failed to get timetable data' });
    }
});

// Cache for weather comment
let weatherCommentCache = {
    title: '',
    comment: '',
    lastUpdated: 0
};

async function updateWeatherCommentCache() {
    try {
        console.log('Updating weather comment cache...');
        
        // Fetch the JSON data directly from weathernews API
        const jsonUrl = 'https://weathernews.jp/comment/map_area/japan.json';
        const response = await fetch(jsonUrl, {
            headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
        });
        const data = await response.json();
        
        console.log('Fetched data:', JSON.stringify(data).substring(0, 200));
        
        // Extract title and comment
        let title = '';
        let comment = '';
        
        if (data.title) {
            // title has 'day' and 'week' properties, we'll use 'day' by default
            title = data.title.day || data.title.week || '';
        }
        
        if (data.comment) {
            // comment has 'day' and 'week' properties, we'll use 'day' by default
            comment = data.comment.day || data.comment.week || '';
        }
        
        console.log('Extracted title:', title);
        console.log('Extracted comment:', comment);

        if (title && comment) {
            weatherCommentCache = {
                title,
                comment,
                lastUpdated: Date.now()
            };
            console.log('Weather comment cache updated successfully');
        } else {
            console.warn('Failed to parse weather comment from weathernews.jp API');
        }
    } catch (error) {
        console.error('Error updating weather comment cache:', error);
    }
}

// Update cache on start
updateWeatherCommentCache();
// Update every 30 minutes
setInterval(updateWeatherCommentCache, 30 * 60 * 1000);

app.get('/api/weather-comment', (req, res) => {
    res.json(weatherCommentCache);
});

app.listen(PORT, () => {
    console.log(`Digital Signage Player running at http://localhost:${PORT}`);
});
