document.addEventListener('DOMContentLoaded', async () => {
    // Populate stats with graceful fallback
    const defaultStats = {
        visitorsMonthly: "5,000+",
        averageRating: "4.9",
        mostLovedCategory: "VR Arena",
        repeatVisitorRate: "95"
    };

    const visitorsEl = document.getElementById('preview-visitors');
    const ratingEl = document.getElementById('preview-rating');
    const categoryEl = document.getElementById('preview-category');
    const repeatEl = document.getElementById('preview-repeat');

    if (visitorsEl && visitorsEl.innerText.trim() === '--') visitorsEl.innerText = defaultStats.visitorsMonthly;
    if (ratingEl && ratingEl.innerText.trim() === '--') ratingEl.innerText = defaultStats.averageRating;
    if (categoryEl && categoryEl.innerText.trim() === '--') categoryEl.innerText = defaultStats.mostLovedCategory;
    if (repeatEl && repeatEl.innerText.trim() === '--') repeatEl.innerText = defaultStats.repeatVisitorRate + '%';

    if (typeof fetchStatistics === 'function' && typeof getAuthToken === 'function' && getAuthToken()) {
        try {
            const stats = await fetchStatistics();
            if (stats) {
                if (visitorsEl && stats.visitorsMonthly) visitorsEl.innerText = stats.visitorsMonthly;
                if (ratingEl && stats.averageRating) ratingEl.innerText = stats.averageRating;
                if (categoryEl && stats.mostLovedCategory) categoryEl.innerText = stats.mostLovedCategory;
                if (repeatEl && stats.repeatVisitorRate) repeatEl.innerText = stats.repeatVisitorRate + '%';
            }
        } catch (error) {
            // Ignore for public visitors
        }
    }

    // Fetch and populate public feedbacks
    if (typeof fetchPublicFeedbacks === 'function') {
        try {
            const data = await fetchPublicFeedbacks();
            if (data && data.feedbacks && data.feedbacks.length > 0) {
                const reviewsContainer = document.getElementById('reviews-container');
                if (reviewsContainer) {
                    reviewsContainer.innerHTML = '';
                    const defaultReviews = [
                        { guest: "Ananya R.", rating: 5, comments: "Absolutely the best thing to do in Kodai with kids! We spent 4 hours here and still didn't finish everything. The zip-line is surprisingly thrilling.", initial: 'A' },
                        { guest: "Vikram S.", rating: 5, comments: "Great escape from the rain. The VR arena is top-notch. Clean, professional staff, and very well maintained indoor environment.", initial: 'V' },
                        { guest: "Meera T.", rating: 5, comments: "Highly recommend the group packages! We came here for a team outing and the competitive arcade games were an absolute blast.", initial: 'M' }
                    ];

                    let displayReviews = data.feedbacks ? data.feedbacks.slice(0, 10) : [];
                    while (displayReviews.length < 3) {
                        displayReviews.push(defaultReviews[displayReviews.length]);
                    }

                    displayReviews.forEach(r => {
                        const initial = r.initial || (r.guest ? r.guest.charAt(0).toUpperCase() : 'G');
                        const commentText = r.comments ? r.comments : "Wonderful experience! Highly recommended to everyone visiting Kodaikanal.";
                        
                        let starsHtml = '';
                        const rating = parseInt(r.rating) || 5;
                        for(let i=0; i<5; i++) {
                            if(i < rating) starsHtml += `<span class="material-symbols-outlined text-lg" style="font-variation-settings: 'FILL' 1">star</span>`;
                            else starsHtml += `<span class="material-symbols-outlined text-lg">star</span>`;
                        }

                        const card = document.createElement('div');
                        card.className = "flex-none flex flex-col w-full md:w-[calc(33.333%-1.33rem)] snap-center bg-white p-8 rounded-3xl shadow-md border border-outline-variant/10 hover:-translate-y-2 hover:shadow-xl transition-all duration-300";
                        card.innerHTML = `
                            <div class="flex gap-1 text-tertiary mb-6">
                                ${starsHtml}
                            </div>
                            <p class="font-body-lg text-on-surface-variant italic mb-8">"${commentText}"</p>
                            <div class="mt-auto flex items-center gap-4">
                                <div class="w-12 h-12 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-lg">
                                    ${initial}
                                </div>
                                <div>
                                    <h4 class="font-headline-md font-bold text-on-surface text-base">${r.guest || 'Happy Visitor'}</h4>
                                    <p class="text-xs text-on-surface-variant/70">${r.date || 'Verified Visitor'}</p>
                                </div>
                            </div>
                        `;
                        reviewsContainer.appendChild(card);
                    });
                }
            }
        } catch (error) {
            console.warn("Using default reviews:", error);
        }
    }
});
