const SLIDE_DURATION = 15000; // 15 seconds per slide
const REFRESH_INTERVAL = 60000; // Check for new slides every minute

let slides = [];
let currentSlideIndex = 0;
const iframe = document.getElementById('slide-container');

async function fetchSlides() {
    try {
        const response = await fetch('/api/slides');
        if (!response.ok) throw new Error('Failed to fetch slides');
        const newSlides = await response.json();

        // Simple check if slides changed (length or content)
        // For a robust solution, we might compare content, but this is a simple prototype.
        // We'll just update the list. If the current slide is no longer in the list, reset index.

        const oldSlidesJSON = JSON.stringify(slides);
        const newSlidesJSON = JSON.stringify(newSlides);

        if (oldSlidesJSON !== newSlidesJSON) {
            console.log('Slide list updated:', newSlides);
            slides = newSlides;

            // If we have no slides, show a placeholder or blank
            if (slides.length === 0) {
                iframe.src = 'about:blank';
            } else if (iframe.src === 'about:blank') {
                // If we were blank, start immediately
                showNextSlide();
            }
        }
    } catch (error) {
        console.error('Error fetching slides:', error);
    }
}

function showNextSlide() {
    if (slides.length === 0) return;

    currentSlideIndex = (currentSlideIndex + 1) % slides.length;
    const slide = slides[currentSlideIndex];

    // Add timestamp to prevent caching if desired, but for local files it might not be needed as much.
    // However, to ensure updates to the file itself are seen, a timestamp is good.
    iframe.src = `/resource/${slide}?t=${Date.now()}`;
}

// Initial fetch
fetchSlides().then(() => {
    if (slides.length > 0) {
        // Show first slide immediately
        currentSlideIndex = -1; // showNextSlide will increment to 0
        showNextSlide();
    }
});

// Cycle slides
setInterval(showNextSlide, SLIDE_DURATION);

// Refresh slide list periodically
setInterval(fetchSlides, REFRESH_INTERVAL);
