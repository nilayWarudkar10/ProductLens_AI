// ==========================================
// PRODUCTLENS - COMPLETE SCRIPT.JS
// ==========================================

const $ = id => document.getElementById(id);
const out = $('out');
const arr = x => Array.isArray(x) ? x : [];

let signedInUser = null;
let sessionPending = null;
let pendingProduct = null;

let historyCache = null;
let historyGeneration = 0;

let exploreItems = [];
let exploreTime = 0;
let exploreGeneration = 0;

let healthBusy = false;
let healthVersion = 0;

const HISTORY_TTL = 300000;
const EXPLORE_TTL = 60000;

const healthFields = [
    'allergies',
    'conditions',
    'diet',
    'goals',
    'avoid'
];

// ==========================================
// DOM UTILITIES
// ==========================================

function add(parent, tag, value = '', className = '') {
    const element = document.createElement(tag);
    element.textContent = value ?? '';

    if (className) {
        element.className = className;
    }

    parent.append(element);
    return element;
}

function section(title, wide = false) {
    const element = add(
        out, 'section', '', wide ? 'wide' : ''
    );

    if (title) {
        add(element, 'h2', title);
    }

    return element;
}

function link(parent, source, label) {
    if (!source) return;

    try {
        const url = new URL(source.url);

        if (!['http:', 'https:'].includes(url.protocol)) {
            return;
        }

        const anchor = add(
            parent,
            'a',
            label || source.title || url.hostname
        );

        anchor.href = url.href;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';

        return anchor;

    } catch {
        return;
    }
}

// ==========================================
// LOADING ANIMATION
// ==========================================

const loadingButtons = new WeakMap();

function setButtonLoading(button, loading, text) {
    if (!button) return;

    if (loading) {
        if (!loadingButtons.has(button)) {
            loadingButtons.set(button, {
                nodes: Array.from(button.childNodes),
                disabled: button.disabled
            });
        }

        button.classList.add('is-loading');
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');

        if (text) {
            button.textContent = text;
        }

    } else {
        const original = loadingButtons.get(button);

        button.classList.remove('is-loading');
        button.removeAttribute('aria-busy');

        if (original) {
            button.replaceChildren(...original.nodes);
            button.disabled = original.disabled;
            loadingButtons.delete(button);
        }
    }
}

// ==========================================
// API REQUESTS
// ==========================================

async function request(url, options = {}) {
    const user = signedInUser;

    const response = await fetch(url, {
        cache: 'no-store',
        ...options
    });

    let data;

    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (
        response.status === 401 &&
        !url.startsWith('/auth/') &&
        signedInUser === user
    ) {
        returnHome();
        startLogin();
    }

    if (!response.ok) {
        throw Error(
            typeof data.detail === 'string'
                ? data.detail
                : `Request failed (${response.status})`
        );
    }

    return data;
}

function post(url, payload) {
    return request(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    });
}

// ==========================================
// CACHE MANAGEMENT
// ==========================================

function invalidateHistory() {
    historyCache = null;
    historyGeneration++;

    exploreItems = [];
    exploreTime = 0;
    exploreGeneration++;

    $('explore-grid').replaceChildren();
}

function formatDate(value) {
    if (!value) return 'Not recorded';

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? 'Not recorded'
        : date.toLocaleString();
}

// ==========================================
// FIVE STAR RATING
// ==========================================

function starRating(parent, score, extraClass = '') {
    const wrap = add(
        parent,
        'span',
        '',
        'star-rating ' + extraClass
    );

    if (
        typeof score !== 'number' ||
        !Number.isFinite(score) ||
        score < 0 ||
        score > 10
    ) {
        wrap.textContent =
            'Unrated — insufficient evidence';

        return wrap;
    }

    const value = score / 2;

    const stars = add(
        wrap, 'span', '', 'star-icons'
    );

    stars.setAttribute('aria-hidden', 'true');

    for (let i = 0; i < 5; i++) {
        const star = add(
            stars, 'span', '★', 'star-unit'
        );

        const fill = add(
            star, 'span', '★', 'star-fill'
        );

        fill.style.width = `${
            Math.max(
                0,
                Math.min(1, value - i)
            ) * 100
        }%`;
    }

    add(
        wrap,
        'span',
        `${Number(value.toFixed(2))}/5 (${score}/10)`,
        'star-label'
    );

    return wrap;
}

// ==========================================
// PRODUCT IMAGE
// ==========================================

function productImage(parent, url) {
    const frame = add(
        parent, 'div', '', 'product-image'
    );

    if (!url) {
        add(frame, 'span', 'No product image found');
        return;
    }

    try {
        const parsed = new URL(url);

        if (parsed.protocol !== 'https:') {
            throw Error('Invalid image URL');
        }

        const img = document.createElement('img');

        img.alt = 'Product image';
        img.loading = 'eager';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';

        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'contain';

        img.onerror = () => {
            img.remove();
            add(frame, 'span', 'Image unavailable');
        };

        frame.appendChild(img);
        img.src = parsed.href;

    } catch {
        add(frame, 'span', 'Invalid image URL');
    }
}

// ==========================================
// LANDING PAGE - FEATURED PRODUCTS
// ==========================================

let featuredLoading = false;
async function loadFeaturedProducts() {

    const track = $('featured-track');
    const status = $('featured-status');

    if (!track || !status || featuredLoading) return;

    featuredLoading = true;

    status.textContent = 'Loading products...';

    try {

        const response = await fetch(
            '/public-explore',
            { cache: 'no-store' }
        );

        if (!response.ok) {
            throw Error('Unable to load products');
        }

        const items = await response.json();

        track.replaceChildren();

        status.textContent = items.length
            ? ''
            : 'No verified products yet.';

        for (const item of items) {

            const card = add(
                track,
                'div',
                '',
                'featured-card'
            );

            productImage(card, item.image_url);

            add(
                card,
                'strong',
                item.product_name || 'Unknown product'
            );

            starRating(card, item.rating);
        }

        updateCarouselButtons();

    } catch (error) {

        status.textContent =
            'Unable to load Explore products.';

        console.error(error);

    } finally {

        featuredLoading = false;
    }
}
// ==========================================
// HORIZONTAL CAROUSEL CONTROLS
// ==========================================

function scrollFeatured(direction) {
    const track = $('featured-track');

    if (!track) return;

    const card = track.querySelector(
        '.featured-card'
    );

    const distance = card
        ? card.getBoundingClientRect().width + 16
        : 250;

    track.scrollBy({
        left: direction * distance * 2,
        behavior: 'smooth'
    });
}

function updateCarouselButtons() {
    const track = $('featured-track');
    const previous = $('featured-prev');
    const next = $('featured-next');

    if (!track || !previous || !next) return;

    previous.disabled =
        track.scrollLeft <= 2;

    next.disabled =
        track.scrollLeft + track.clientWidth >=
        track.scrollWidth - 2;
}

if ($('featured-prev')) {
    $('featured-prev').onclick = () => {
        scrollFeatured(-1);
    };
}

if ($('featured-next')) {
    $('featured-next').onclick = () => {
        scrollFeatured(1);
    };
}

if ($('featured-track')) {
    $('featured-track').addEventListener(
        'scroll',
        updateCarouselButtons,
        { passive: true }
    );
}

window.addEventListener(
    'resize',
    updateCarouselButtons
);

// ==========================================
// OPEN FEATURED PRODUCT AFTER LOGIN
// ==========================================

function openPendingProduct() {
    if (!signedInUser || !pendingProduct) return;

    const product = pendingProduct;

    pendingProduct = null;

    showPage('verify');
    setSearchMode('text');

    $('query').value = product;
    $('query').focus();
}

// ==========================================
// HEALTH PROFILE API
// ==========================================

function healthRequest(method, payload) {
    return request('/health-profile', {
        method,

        headers: {
            'Content-Type': 'application/json'
        },

        ...(payload
            ? { body: JSON.stringify(payload) }
            : {})
    });
}

// ==========================================
// PERSONALIZATION TOGGLE
// ==========================================

function updateToggleLabel() {
    const enabled = $('hp-consent').checked;

    $('hp-toggle-state').textContent =
        enabled ? 'Enabled' : 'Disabled';
}

function fillHealth(data) {
    healthFields.forEach(key => {
        $('hp-' + key).value =
            data[key] || '';
    });

    $('hp-consent').checked =
        data.consent === true;

    updateToggleLabel();
}

function invalidateRecommendation() {
    healthVersion++;

    document.querySelectorAll(
        '.personal-recommendation'
    ).forEach(element => {
        element.remove();
    });
}

// ==========================================
// HEALTH PROFILE ACTIONS
// ==========================================

async function healthAction(method, payload) {
    const user = signedInUser;

    if (!user || healthBusy) return false;

    healthBusy = true;

    const controls = [
        ...$('health-form').querySelectorAll(
            'input, textarea, select, button'
        )
    ];

    const previousStates = controls.map(
        element => element.disabled
    );

    const button =
        method === 'PUT'
            ? $('hp-save')
            : method === 'DELETE'
                ? $('hp-delete')
                : null;

    if (button) {
        setButtonLoading(
            button,
            true,
            method === 'PUT'
                ? 'Saving health profile...'
                : 'Deleting...'
        );
    }

    controls.forEach(element => {
        element.disabled = true;
    });

    $('hp-consent').disabled = true;

    $('hp-status').textContent =
        method === 'GET'
            ? 'Loading health profile...'
            : method === 'PATCH'
                ? 'Updating personalization...'
                : 'Please wait...';

    try {
        const data = await healthRequest(
            method,
            payload
        );

        if (signedInUser !== user) return false;

        if (method === 'PATCH') {
            $('hp-consent').checked =
                data.consent === true;

            updateToggleLabel();

        } else {
            fillHealth(
                method === 'DELETE' ? {} : data
            );
        }

        if (method !== 'GET') {
            invalidateRecommendation();
        }

        if (method === 'DELETE') {
            $('hp-status').textContent =
                'Health profile deleted.';

        } else if (method === 'PUT') {
            $('hp-status').textContent =
                $('hp-consent').checked
                    ? 'Health profile saved. Personalized recommendations are enabled.'
                    : 'Health profile saved. Enable personalization to receive recommendations.';

        } else if (method === 'PATCH') {
            $('hp-status').textContent =
                data.consent
                    ? 'Personalization enabled. Save any edited health fields, then analyze a product.'
                    : 'Personalization disabled. Your health information remains saved.';

        } else {
            $('hp-status').textContent = '';
        }

        return true;

    } catch (error) {
        if (signedInUser === user) {
            $('hp-status').textContent =
                error.message;
        }

        return false;

    } finally {
        healthBusy = false;

        if (button) {
            setButtonLoading(button, false);
        }

        controls.forEach((element, index) => {
            element.disabled =
                previousStates[index];
        });

        $('hp-consent').disabled = false;
    }
}

function loadHealthProfile() {
    return healthAction('GET');
}

// ==========================================
// ENABLE / DISABLE PERSONALIZATION
// ==========================================

$('hp-consent').onchange = async () => {
    const user = signedInUser;
    const desired = $('hp-consent').checked;

    updateToggleLabel();

    if (!user || healthBusy) return;

    const success = await healthAction(
        'PATCH',
        { consent: desired }
    );

    if (!success && signedInUser === user) {
        $('hp-consent').checked = !desired;
        updateToggleLabel();
    }
};

// ==========================================
// SAVE HEALTH INFORMATION
// ==========================================

$('health-form').onsubmit = event => {
    event.preventDefault();

    if (healthBusy) return;

    const data = Object.fromEntries(
        healthFields.map(key => [
            key,
            $('hp-' + key).value.trim()
        ])
    );

    data.consent = $('hp-consent').checked;

    healthAction('PUT', data);
};

// ==========================================
// DELETE HEALTH INFORMATION
// ==========================================

$('hp-delete').onclick = () => {
    if (healthBusy) return;

    if (confirm('Delete your saved health profile?')) {
        healthAction('DELETE');
    }
};

// ==========================================
// PERSONALIZED RECOMMENDATION
// ==========================================

function renderRecommendation(data) {
    const recommendation = data.recommendation;

    if (!recommendation) return;

    const panel = section(
        'Recommendation for you',
        true
    );

    panel.classList.add(
        'personal-recommendation'
    );

    const labels = {
        compatible: 'Appears compatible',
        caution: 'Use with caution',
        avoid: 'Not recommended',
        unknown: 'Insufficient information',
        disabled: 'Personalization disabled'
    };

    const symbols = {
        compatible: '✓',
        caution: '⚠',
        avoid: '✕',
        unknown: '?',
        disabled: 'ⓘ'
    };

    const status = Object.hasOwn(
        labels,
        recommendation.status
    )
        ? recommendation.status
        : 'unknown';

    add(
        panel,
        'strong',
        `${symbols[status]} ${labels[status]}`,
        'recommendation-status ' + status
    );

    if (status !== 'disabled') {
        add(
            panel,
            'small',
            'Based on your saved health profile'
        );
    }

    add(
        panel,
        'p',
        recommendation.summary ||
        'No recommendation available.'
    );

    if (arr(recommendation.reasons).length) {
        add(
            panel,
            'h3',
            'Why this recommendation?'
        );

        const list = add(panel, 'ul');

        for (const reason of recommendation.reasons) {
            add(list, 'li', reason);
        }
    }

    if (arr(recommendation.alternatives).length) {
        add(
            panel,
            'h3',
            'Alternatives to consider'
        );

        const list = add(panel, 'ul');

        for (const item of recommendation.alternatives) {
            add(list, 'li', item);
        }
    }

    const sources = arr(data.sources);

    const validSources = arr(
        recommendation.source_ids
    ).map(id =>
        sources.find(source => source.id === id)
    ).filter(Boolean);

    if (validSources.length) {
        add(panel, 'h3', 'Supporting evidence');

        const refs = add(
            panel, 'div', '', 'refs'
        );

        for (const source of validSources) {
            link(
                refs,
                source,
                'Source ' + source.id
            );
        }
    }

    add(
        panel,
        'small',
        'AI guidance only, not medical advice or an allergy safety guarantee. Check the exact product label.'
    );

    if (status === 'disabled') {
        const button = add(
            panel,
            'button',
            'Open Health page'
        );

        button.type = 'button';

        button.onclick = () => {
            showPage('health-page');
        };
    }

    if (
        out.firstElementChild &&
        out.firstElementChild !== panel
    ) {
        out.firstElementChild.after(panel);
    }
}

// ==========================================
// RENDER PRODUCT REPORT
// ==========================================

function render(data) {
    out.replaceChildren();

    const sources = arr(data.sources);

    const findSource = id => sources.find(
        source => source.id === id
    );

    function refs(parent, ids) {
        const valid = arr(ids).filter(
            id => findSource(id)
        );

        if (!valid.length) return;

        const container = add(
            parent, 'div', '', 'refs'
        );

        for (const id of valid) {
            link(
                container,
                findSource(id),
                'Source ' + id
            );
        }
    }

    // PRODUCT OVERVIEW

    const overviewSection = section('', true);

    const overview = add(
        overviewSection, 'div', '', 'overview'
    );

    productImage(overview, data.image_url);

    const info = add(
        overview, 'div', '', 'overview-info'
    );

    add(
        info,
        'div',
        'PRODUCT OVERVIEW',
        'eyebrow'
    );

    add(
        info,
        'h2',
        data.product_name || 'Product report'
    );

    add(
        info,
        'p',
        data.description ||
        'No description available.'
    );

    add(
        info,
        'small',
        `Confidence: ${data.confidence || 'unknown'} · ${
            data.coverage || 'Coverage unavailable'
        }`
    );

    // OVERALL RATING

    const scoreBox = add(
        overview, 'div', '', 'scorebox'
    );

    add(
        scoreBox,
        'div',
        'AI product rating',
        'small'
    );

    starRating(
        scoreBox,
        data.rating,
        'overall-stars'
    );

    if (data.partial_search) {
        add(
            overviewSection,
            'p',
            'Some research was unavailable; this report uses remaining evidence.'
        );
    }

    // SAFETY AND LEGAL ALERTS

    const safetySection = section(
        'Safety & Legal Alerts',
        true
    );

    const alerts = arr(data.safety_alerts);

    if (!alerts.length) {
        add(
            safetySection,
            'p',
            data.safety_search_partial
                ? 'Safety and legal research incomplete. No conclusion can be drawn.'
                : 'No safety or legal alerts found in available sources.'
        );
    }

    const alertLabels = {
        ban: 'Reported ban',
        restriction: 'Reported restriction',
        recall: 'Product recall',
        warning: 'Possible harm',
        legal: 'Legal issue'
    };

    for (const alert of alerts) {
        const article = add(
            safetySection,
            'article',
            '',
            'safety-alert'
        );

        const row = add(
            article, 'div', '', 'between'
        );

        add(row, 'strong', alert.title);

        add(
            row,
            'span',
            alertLabels[alert.kind] || 'Alert',
            'tag ' + (
                alert.kind === 'legal'
                    ? 'uncertain'
                    : 'contradicted'
            )
        );

        add(
            article,
            'p',
            `Country: ${alert.country || 'Unknown'} · Date: ${alert.date || 'Unknown'}`,
            'small'
        );

        add(article, 'p', alert.reason);

        add(
            article,
            'p',
            `Status: ${alert.status || 'Unknown'}`,
            'small'
        );

        refs(article, alert.source_ids);
    }

    if (data.safety_search_partial && alerts.length) {
        add(
            safetySection,
            'p',
            'Some safety or legal research was unavailable.',
            'small'
        );
    }

    add(
        safetySection,
        'small',
        'AI summary of available evidence, not a comprehensive worldwide safety or legal clearance.'
    );

    // TRUE / FALSE PRODUCT CLAIMS

    const claims = arr(data.claims);

    const groups = [
        [
            'supported',
            'True claims',
            'Supported by available evidence',
            '✓ True'
        ],
        [
            'contradicted',
            'False claims',
            'Contradicted by available evidence',
            '✕ False'
        ],
        [
            'uncertain',
            'Unverified claims',
            'Insufficient or inconclusive evidence',
            'Unverified'
        ]
    ];

    for (
        const [status, title, description, label]
        of groups
    ) {
        const group = section(title, true);

        group.classList.add(
            'claim-group',
            'claim-' + status
        );

        add(group, 'p', description, 'small');

        const matching = claims.filter(claim => {
            const known =
                ['supported', 'contradicted']
                    .includes(claim.status)
                &&
                arr(claim.source_ids)
                    .some(id => findSource(id));

            return (
                known
                    ? claim.status
                    : 'uncertain'
            ) === status;
        });

        if (!matching.length) {
            add(
                group,
                'p',
                'No claims in this category.',
                'small'
            );
        }

        for (const claim of matching) {
            const article = add(
                group, 'article', '', 'claim-card'
            );

            const row = add(
                article, 'div', '', 'between'
            );

            add(row, 'strong', claim.claim);

            const tag = add(
                row,
                'span',
                label,
                'tag ' + status
            );

            if (status === 'supported') {
                article.style.borderLeft =
                    '4px solid #16a34a';

                tag.style.color = '#15803d';
                tag.style.backgroundColor = '#dcfce7';

            } else if (status === 'contradicted') {
                article.style.borderLeft =
                    '4px solid #dc2626';

                tag.style.color = '#b91c1c';
                tag.style.backgroundColor = '#fee2e2';

            } else {
                article.style.borderLeft =
                    '4px solid #d97706';

                tag.style.color = '#92400e';
                tag.style.backgroundColor = '#fef3c7';
            }

            if (claim.reason) {
                add(
                    article,
                    'p',
                    claim.reason,
                    'small'
                );
            }

            refs(article, claim.source_ids);
        }
    }

    // RATING BREAKDOWN

    const ratingSection = section(
        'Rating breakdown'
    );

    if (!arr(data.scores).length) {
        add(
            ratingSection,
            'p',
            'No criteria rated.'
        );
    }

    for (const item of arr(data.scores)) {
        const article = add(
            ratingSection, 'article'
        );

        const row = add(
            article, 'div', '', 'between'
        );

        add(row, 'strong', item.criterion);

        starRating(row, item.score);

        add(
            article,
            'p',
            item.reason || '',
            'small'
        );

        refs(article, item.source_ids);
    }

    // WHERE TO BUY

    const buyingSection = section(
        'Where to buy',
        true
    );

    let validLinks = 0;

    for (const item of arr(data.buying)) {
        const source = findSource(item.source_id);

        if (source) {
            const article = add(
                buyingSection,
                'article',
                '',
                'buy'
            );

            if (link(article, source)) {
                add(
                    article,
                    'p',
                    item.reason || ''
                );

                validLinks++;
            }
        }
    }

    if (!validLinks) {
        add(
            buyingSection,
            'p',
            'No matching retailer listing found.'
        );
    }

    add(
        buyingSection,
        'small',
        'Availability and seller reliability are not independently verified.'
    );

    // SOURCES AND LIMITATIONS

    const sourceSection = section('', true);

    const details = add(
        sourceSection, 'details'
    );

    add(
        details,
        'summary',
        `Sources & limitations (${sources.length})`
    );

    add(
        details,
        'p',
        data.limitations || ''
    );

    const sourceList = add(
        details, 'div', '', 'source-list'
    );

    for (const source of sources) {
        link(
            sourceList,
            source,
            `${source.id}. ${source.title || source.url}`
        );
    }
}

// ==========================================
// SERVER STATUS
// ==========================================

fetch('/health')
    .then(response => response.json())
    .then(data => {
        $('health').textContent =
            data.tavily && data.gemini
                ? 'API keys configured'
                : 'API key configuration incomplete';
    })
    .catch(() => {
        $('health').textContent =
            'Server status unavailable';
    });

// ==========================================
// IMAGE UPLOAD
// ==========================================

const photo = $('photo');

let previewUrl = null;

function clearPhoto() {
    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
    }

    previewUrl = null;
    photo.value = '';

    $('preview-image').removeAttribute('src');
    $('photo-preview').hidden = true;
}

photo.onchange = () => {
    const file = photo.files[0];

    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
    }

    if (!file) {
        clearPhoto();
        return;
    }

    const allowedTypes = [
        'image/jpeg',
        'image/png',
        'image/webp'
    ];

    if (
        file.size > 10 * 1024 * 1024 ||
        !allowedTypes.includes(file.type)
    ) {
        clearPhoto();

        $('status').textContent =
            'Choose a JPG, PNG or WebP image under 10 MB.';

        return;
    }

    previewUrl = URL.createObjectURL(file);

    $('preview-image').src = previewUrl;
    $('photo-preview').hidden = false;
};

$('remove-photo').onclick = clearPhoto;

function encodePhoto(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => {
            resolve(reader.result.split(',')[1]);
        };

        reader.onerror = () => {
            reject(Error('Could not read image.'));
        };

        reader.readAsDataURL(file);
    });
}

// ==========================================
// PRODUCT ANALYSIS
// ==========================================

$('form').onsubmit = async event => {
    event.preventDefault();

    const text = $('query').value.trim();
    const file = cameraPhotoFile || photo.files[0];

    const button = $('go');
    const status = $('status');
    const user = signedInUser;

    const analysisHealthVersion = healthVersion;

    if (!user || button.disabled) return;

    if (healthBusy) {
        status.textContent =
            'Please wait for the health profile update to finish.';
        return;
    }

    if (!text && !file) {
        status.textContent =
            'Enter a product name or add a photo.';
        return;
    }

    setButtonLoading(
        button,
        true,
        file
            ? 'Identifying product...'
            : 'Analyzing product...'
    );

    photo.disabled = true;
    $('remove-photo').disabled = true;

    out.replaceChildren();
    status.className = 'status';

    try {
        // IDENTIFY PRODUCT IMAGE

        if (file) {
            status.textContent =
                'Identifying product from photo...';

            const image = await encodePhoto(file);

            if (signedInUser !== user) return;

            const identified = await post(
                '/identify',
                { image, text }
            );

            if (signedInUser !== user) return;

            clearPhoto();
            setSearchMode('text', true);

            $('query').value =
                identified.product_name;

            status.textContent =
                'Identified: ' +
                identified.product_name +
                '. Check or edit the name, then select Analyze product.';

            return;
        }

        // PRODUCT IMAGE PREVIEW

        status.textContent =
            'Researching and analyzing product...';

        const preview = section('', true);

        const previewRow = add(
            preview, 'div', '', 'overview'
        );

        const previewInfo = add(
            previewRow, 'div', '', 'overview-info'
        );

        add(previewInfo, 'h2', text);

        add(
            previewInfo,
            'p',
            'Searching product evidence and generating recommendations...'
        );

        let previewActive = true;

        post('/product-image', { text })
            .then(data => {
                if (
                    previewActive &&
                    preview.isConnected &&
                    signedInUser === user &&
                    data.image_url
                ) {
                    productImage(
                        previewRow,
                        data.image_url
                    );

                    add(
                        previewInfo,
                        'small',
                        'Web image preview — product match not yet confirmed.'
                    );
                }
            })
            .catch(error => {
                console.warn(
                    'Product image search failed:',
                    error.message
                );
            });

        // ANALYZE PRODUCT

        let result;

        try {
            result = await post(
                '/analyze',
                { text }
            );
        } finally {
            previewActive = false;
        }

        if (signedInUser !== user) return;

        render(result);

        // PERSONALIZED RECOMMENDATION

        if (
            healthVersion === analysisHealthVersion &&
            !healthBusy
        ) {
            renderRecommendation(result);

        } else {
            const panel = section(
                'Recommendation for you',
                true
            );

            panel.classList.add(
                'personal-recommendation'
            );

            add(
                panel,
                'p',
                'Your health settings changed during analysis. Analyze this product again for an updated recommendation.'
            );
        }

        // UPDATE HISTORY AND EXPLORE

        if (result.history_saved) {
            invalidateHistory();

            if (!$('history').hidden) {
                loadHistory();
            }

            if (!$('explore').hidden) {
                loadExplore();
            }
        }

        status.textContent =
            result.history_saved
                ? 'Analysis complete.'
                : 'Analysis complete. History could not be saved.';

    } catch (error) {
        if (signedInUser === user) {
            status.className = 'status error';

            status.textContent =
                error.message ||
                'Unable to connect.';
        }

    } finally {
        setButtonLoading(button, false);

        photo.disabled = false;
        $('remove-photo').disabled = false;
    }
};

// ==========================================
// AUTHENTICATION
// ==========================================

const authDialog = $('auth-dialog');

let authMode = 'login';

// ==========================================
// SHOW / HIDE PASSWORD
// ==========================================

function setPasswordVisibility(visible) {
    const toggle = $('show-password');

    toggle.setAttribute(
        'aria-pressed',
        String(visible)
    );

    toggle.textContent =
        visible
            ? 'Hide passwords'
            : 'Show passwords';

    const type =
        visible ? 'text' : 'password';

    $('auth-password').type = type;
    $('auth-confirm').type = type;
}

$('show-password').onclick = event => {
    event.preventDefault();

    const visible =
        $('show-password')
            .getAttribute('aria-pressed') !== 'true';

    setPasswordVisibility(visible);
};

// ==========================================
// LOGIN / SIGNUP MODE
// ==========================================

function setAuthMode(mode) {
    authMode = mode;

    const signup = mode === 'signup';

    $('auth-heading').textContent =
        signup
            ? 'Create your account'
            : 'Welcome back';

    $('auth-description').textContent =
        signup
            ? 'Save your personal product history.'
            : 'Sign in to your ProductLens account.';

    $('confirm-field').hidden = !signup;
    $('auth-confirm').required = signup;
    $('auth-confirm').value = '';

    $('login-tab').classList.toggle(
        'active', !signup
    );

    $('signup-tab').classList.toggle(
        'active', signup
    );

    $('name-field').hidden = !signup;
    $('auth-name').required = signup;

    $('auth-password').autocomplete =
        signup
            ? 'new-password'
            : 'current-password';

    $('auth-submit').textContent =
        signup
            ? 'Create account'
            : 'Login';

    $('auth-status').textContent = '';

    setPasswordVisibility(false);
}

// ==========================================
// ACCEPT AUTHENTICATED USER
// ==========================================

function acceptUser(user) {
    if (!user || !user.email) {
        throw Error('Invalid user information.');
    }

    invalidateHistory();
    invalidateRecommendation();

    signedInUser = user;

    $('health-form').reset();
    $('hp-consent').checked = false;

    updateToggleLabel();

    $('hp-status').textContent = '';

    $('profile-name').textContent =
        user.name || 'User';

    $('profile-email').textContent =
        user.email;

    $('profile-avatar').textContent =
        (user.name || user.email || 'U')
            .slice(0, 1)
            .toUpperCase();

    $('profile-created').textContent =
        formatDate(user.created_at);

    $('profile-login').textContent =
        formatDate(user.last_login);

    $('profile-count').textContent = '—';

    enterDashboard();

    openPendingProduct();
}

// ==========================================
// LOAD ACCOUNT PROFILE
// ==========================================

async function loadProfile() {
    const user = signedInUser;

    if (!user) return;

    $('profile-status').textContent =
        'Loading profile...';

    try {
        const response = await fetch(
            '/auth/profile',
            { cache: 'no-store' }
        );

        const data = await response.json();

        if (signedInUser !== user) return;

        if (response.status === 401) {
            returnHome();
            startLogin();
            return;
        }

        if (!response.ok) {
            throw Error(
                data.detail || 'Profile unavailable'
            );
        }

        $('profile-created').textContent =
            formatDate(data.created_at);

        $('profile-login').textContent =
            formatDate(data.last_login);

        $('profile-count').textContent =
            data.verified_count ?? 0;

        $('profile-status').textContent = '';

    } catch (error) {
        if (signedInUser === user) {
            $('profile-status').textContent =
                error.message;
        }
    }
}

// ==========================================
// RETURN TO LANDING PAGE
// ==========================================

function returnHome() {
    signedInUser = null;
    pendingProduct = null;

    invalidateHistory();
    invalidateRecommendation();

    closeCamera();
    clearPhoto();

    $('health-form').reset();
    $('hp-consent').checked = false;

    updateToggleLabel();

    $('hp-status').textContent = '';
    $('query').value = '';

    $('dashboard').hidden = true;
    $('landing').hidden = false;

    out.replaceChildren();

    $('history-grid').replaceChildren();
    $('explore-grid').replaceChildren();

    $('history-status').textContent = '';
    $('explore-status').textContent = '';
    $('explore-search').value = '';

    $('profile-name').textContent = '';
    $('profile-email').textContent = '';
    $('profile-avatar').textContent = '';
    $('profile-created').textContent = '';
    $('profile-login').textContent = '';
    $('profile-count').textContent = '—';
    $('profile-status').textContent = '';

    $('status').textContent = '';

    loadFeaturedProducts();
}

// ==========================================
// DASHBOARD NAVIGATION
// ==========================================

function showPage(page) {
    if (!signedInUser) return;

    closeCamera();

    document.querySelectorAll('.dashboard-page')
        .forEach(element => {
            element.hidden =
                element.id !== page;
        });

    document.querySelectorAll('[data-page]')
        .forEach(element => {
            const active =
                element.dataset.page === page;

            element.classList.toggle(
                'active', active
            );

            if (active) {
                element.setAttribute(
                    'aria-current', 'page'
                );
            } else {
                element.removeAttribute(
                    'aria-current'
                );
            }
        });

    if (window.matchMedia('(max-width: 850px)').matches) {
        setSidebarCollapsed(true);
    }

    if (page === 'history') {
        loadHistory();
    }

    if (page === 'explore') {
        loadExplore();
    }

    if (page === 'profile') {
        loadProfile();
    }

    if (page === 'health-page') {
        loadHealthProfile();
    }
}

function enterDashboard() {
    $('landing').hidden = true;
    $('dashboard').hidden = false;

    setSidebarCollapsed(
        window.matchMedia('(max-width: 850px)').matches
    );
    showPage('verify');

    window.scrollTo(0, 0);
}

function setSidebarCollapsed(collapsed) {
    const dashboard = $('dashboard');
    const toggle = $('sidebar-toggle');

    dashboard.classList.toggle('sidebar-collapsed', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute(
        'aria-label',
        collapsed ? 'Show navigation' : 'Hide navigation'
    );
}

$('sidebar-toggle').onclick = () => {
    setSidebarCollapsed(
        !$('dashboard').classList.contains('sidebar-collapsed')
    );
};

// ==========================================
// RESTORE LOGIN SESSION
// ==========================================

async function restoreSession(button) {
    if (sessionPending) {
        return sessionPending;
    }

    setButtonLoading(button, true, 'Checking session...');

    const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, 15000);

    sessionPending = (async () => {
        try {
            const response = await fetch(
                '/auth/me',
                {
                    cache: 'no-store',
                    signal: controller.signal
                }
            );

            if (response.status === 401) {
                return null;
            }

            if (!response.ok) {
                throw Error(
                    'Unable to check login session.'
                );
            }

            const user = await response.json();

            if (
                user &&
                user.email &&
                !signedInUser
            ) {
                acceptUser(user);
            }

            return user;

        } finally {
            clearTimeout(timeout);

            setButtonLoading(button, false);
        }
    })();

    try {
        return await sessionPending;

    } finally {
        sessionPending = null;
    }
}

// ==========================================
// GET STARTED / SIGN IN
// ==========================================

async function startLogin(button) {
    if (signedInUser) {
        enterDashboard();
        openPendingProduct();
        return;
    }

    let sessionError = '';

    try {
        await restoreSession(button);

    } catch (error) {
        sessionError =
            error.name === 'AbortError'
                ? 'Session check timed out. Please sign in.'
                : error.message;
    }

    if (!signedInUser) {
        setAuthMode('login');

        if (sessionError) {
            $('auth-status').textContent =
                sessionError;
        }

        if (!authDialog.open) {
            authDialog.showModal();
        }
    }
}

$('get-started').onclick = () => startLogin($('get-started'));
$('sign-in').onclick = () => startLogin($('sign-in'));

$('close-auth').onclick = () => {
    if (!$('auth-submit').disabled) {
        pendingProduct = null;
        authDialog.close();
    }
};

authDialog.addEventListener(
    'cancel',
    event => {
        if ($('auth-submit').disabled) {
            event.preventDefault();
        } else {
            pendingProduct = null;
        }
    }
);

$('login-tab').onclick = () => {
    setAuthMode('login');
};

$('signup-tab').onclick = () => {
    setAuthMode('signup');
};

// ==========================================
// LOGIN / SIGNUP FORM
// ==========================================

$('auth-form').onsubmit = async event => {
    event.preventDefault();

    const button = $('auth-submit');

    if (button.disabled) return;

    const email = $('auth-email').value.trim();
    const password = $('auth-password').value;
    const name = $('auth-name').value.trim();
    const mode = authMode;

    if (mode === 'signup') {
        if (!name) {
            $('auth-status').textContent =
                'Enter your full name.';
            return;
        }

        if (password.length < 8) {
            $('auth-status').textContent =
                'Password must contain at least 8 characters.';
            return;
        }

        if (password !== $('auth-confirm').value) {
            $('auth-status').textContent =
                'Passwords do not match.';
            return;
        }
    }

    setButtonLoading(
        button,
        true,
        mode === 'signup'
            ? 'Creating account...'
            : 'Signing in...'
    );

    $('login-tab').disabled = true;
    $('signup-tab').disabled = true;
    $('close-auth').disabled = true;

    $('auth-status').textContent =
        'Please wait...';

    try {
        const user = await post(
            '/auth/' + mode,
            { name, email, password }
        );

        if (!user || !user.email) {
            throw Error(
                'Invalid authentication response.'
            );
        }

        $('auth-form').reset();

        setPasswordVisibility(false);

        authDialog.close();

        acceptUser(user);

    } catch (error) {
        $('auth-status').textContent =
            error.message;

    } finally {
        setButtonLoading(button, false);

        $('login-tab').disabled = false;
        $('signup-tab').disabled = false;
        $('close-auth').disabled = false;
    }
};

// ==========================================
// SIDEBAR BUTTONS
// ==========================================

document.querySelectorAll('[data-page]')
    .forEach(element => {
        element.onclick = () => {
            showPage(element.dataset.page);
        };
    });

// ==========================================
// LOGOUT
// ==========================================

$('confirm-logout').onclick = async () => {
    const button = $('confirm-logout');

    if (button.disabled) return;

    setButtonLoading(
        button,
        true,
        'Logging out...'
    );

    try {
        await post('/auth/logout', {});

        returnHome();

        location.reload();

    } catch (error) {
        alert(error.message);

    } finally {
        setButtonLoading(button, false);
    }
};

// ==========================================
// CAMERA
// ==========================================

let cameraStream = null;
let cameraGeneration = 0;
let facing = 'environment';

function closeCamera() {
    cameraGeneration++;

    cameraStream?.getTracks().forEach(track => {
        track.stop();
    });

    cameraStream = null;

    $('camera-video').srcObject = null;
    $('camera-panel').hidden = true;
}

async function openCamera() {
    if (!signedInUser) return;

    closeCamera();

    const generation = cameraGeneration;

    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw Error(
                'Camera requires localhost or HTTPS.'
            );
        }

        const stream =
            await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: {
                        ideal: facing
                    },
                    width: {
                        ideal: 1280
                    }
                },
                audio: false
            });

        if (generation !== cameraGeneration) {
            stream.getTracks().forEach(track => {
                track.stop();
            });

            return;
        }

        cameraStream = stream;

        $('camera-video').srcObject = stream;
        $('camera-panel').hidden = false;

    } catch (error) {
        if (generation === cameraGeneration) {
            closeCamera();

            $('status').textContent =
                error.message;
        }
    }
}

$('open-camera').onclick = () => {
    if (!$('go').disabled) {
        openCamera();
    }
};

$('close-camera').onclick = closeCamera;

$('switch-camera').onclick = () => {
    facing =
        facing === 'environment'
            ? 'user'
            : 'environment';

    openCamera();
};

// ==========================================
// CAPTURE CAMERA IMAGE
// ==========================================

$('capture-photo').onclick = () => {
    const video = $('camera-video');

    if (
        !cameraStream ||
        !video.videoWidth ||
        $('go').disabled
    ) {
        return;
    }

    const generation = cameraGeneration;

    const canvas = document.createElement('canvas');

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext('2d');

    context.drawImage(video, 0, 0);

    canvas.toBlob(blob => {
        if (
            !blob ||
            generation !== cameraGeneration
        ) {
            return;
        }

        const file = new File(
            [blob],
            'product-camera.jpg',
            { type: 'image/jpeg' }
        );

        const transfer = new DataTransfer();

        transfer.items.add(file);

        photo.files = transfer.files;

        photo.dispatchEvent(
            new Event('change', {
                bubbles: true
            })
        );

        closeCamera();

    }, 'image/jpeg', 0.85);
};

$('form').addEventListener(
    'submit',
    closeCamera
);

window.addEventListener(
    'pagehide',
    closeCamera
);

// ==========================================
// ANIMATED SEARCH TABS
// ==========================================

let searchMode = 'text';

const textTab = $('text-tab');
const imageTab = $('image-tab');
const searchTabs = $('search-tabs');

const textPanel = $('text-search-panel');
const imagePanel = $('image-search-panel');

function setSearchMode(mode, force = false) {
    if ($('go').disabled && !force) return;

    searchMode = mode;

    const isText = mode === 'text';

    const incomingPanel =
        isText ? textPanel : imagePanel;

    const outgoingPanel =
        isText ? imagePanel : textPanel;

    textTab.classList.toggle(
        'active', isText
    );

    imageTab.classList.toggle(
        'active', !isText
    );

    searchTabs.classList.toggle(
        'image-active', !isText
    );

    incomingPanel.hidden = false;

    incomingPanel.setAttribute(
        'aria-hidden', 'false'
    );

    outgoingPanel.setAttribute(
        'aria-hidden', 'true'
    );

    window.requestAnimationFrame(() => {
        if (searchMode !== mode) return;

        incomingPanel.classList.add(
            'is-active'
        );

        outgoingPanel.classList.remove(
            'is-active'
        );
    });

    window.clearTimeout(
        setSearchMode.hideTimer
    );

    setSearchMode.hideTimer =
        window.setTimeout(() => {
            if (searchMode === mode) {
                outgoingPanel.hidden = true;
            }
        }, 320);

    $('status').textContent = '';

    if (isText) {
        clearPhoto();
        closeCamera();

        if (signedInUser) {
            $('query').focus();
        }

    } else {
        $('query').value = '';
    }
}

textTab.onclick = () => {
    setSearchMode('text');
};

imageTab.onclick = () => {
    setSearchMode('image');
};

// ==========================================
// EXAMPLE PRODUCTS
// ==========================================

document.querySelectorAll('[data-query]')
    .forEach(button => {
        button.onclick = () => {
            if ($('go').disabled) return;

            setSearchMode('text');

            $('query').value =
                button.dataset.query;

            $('query').focus();
        };
    });

// ==========================================
// VERIFY PRODUCT AGAIN
// ==========================================

function verifyAgain(productName, status) {
    if ($('go').disabled) {
        if (status) {
            status.textContent =
                'Wait for the current analysis to finish.';
        }

        return;
    }

    if (!productName || !signedInUser) return;

    showPage('verify');
    setSearchMode('text');

    $('query').value = productName;

    $('form').requestSubmit();
}

// ==========================================
// LOAD PERSONAL HISTORY
// ==========================================
async function loadHistory() {
    const grid = $('history-grid');
    const status = $('history-status');
    const user = signedInUser;

    if (!user) {
        status.textContent = 'Please sign in.';
        return;
    }

    const generation = ++historyGeneration;

    status.textContent = 'Loading history...';

    try {
        const response = await fetch('/history', {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store'
        });

        const items = await response.json();

        if (
            signedInUser !== user ||
            generation !== historyGeneration
        ) return;

        if (!response.ok) {
            throw Error(
                items.detail || 'Unable to load history.'
            );
        }

        if (!Array.isArray(items)) {
            throw Error('Invalid history response.');
        }

        historyCache = {
            user: user.email,
            time: Date.now(),
            items: items
        };

        renderHistory(items);

    } catch (error) {
        if (
            signedInUser !== user ||
            generation !== historyGeneration
        ) return;

        grid.replaceChildren();

        status.textContent = error.message;

        console.error('History error:', error);
    }
}
// ==========================================
// RENDER HISTORY CARDS
function renderHistory(items) {
    const grid = $('history-grid');
    const status = $('history-status');

    grid.replaceChildren();

    if (!items.length) {
        status.textContent =
            'No verified products yet. Analyze a product first.';
        return;
    }

    status.textContent =
        `${items.length} verified products`;

    for (const item of items) {
        const card = add(
            grid,
            'button',
            '',
            'history-card'
        );

        card.type = 'button';

        productImage(card, item.image_url);

        add(
            card,
            'strong',
            item.product_name ||
            item.query ||
            'Unknown product'
        );

        starRating(card, item.rating);

        add(
            card,
            'small',
            item.verified_at
                ? new Date(item.verified_at).toLocaleString()
                : ''
        );

        add(card, 'span', 'Verify again →');

        card.onclick = () => {
            if ($('go').disabled) return;

            showPage('verify');

            setSearchMode('text');

            $('query').value =
                item.product_name || item.query || '';

            $('form').requestSubmit();
        };
    }
}
// ==========================================
// EXPLORE COMMUNITY PRODUCTS
// ==========================================

async function loadExplore() {
    const user = signedInUser;

    if (!user) return;

    const generation = ++exploreGeneration;

    const status = $('explore-status');

    if (
        Date.now() - exploreTime < EXPLORE_TTL
    ) {
        renderExplore();
        return;
    }

    status.textContent =
        'Loading community products...';

    try {
        const response = await fetch(
            '/explore',
            { cache: 'no-store' }
        );

        const data = await response.json();

        if (
            generation !== exploreGeneration ||
            signedInUser !== user
        ) {
            return;
        }

        if (response.status === 401) {
            returnHome();
            startLogin();
            return;
        }

        if (response.status === 503) {
            throw Error(
                'Explore temporarily unavailable. Check the MongoDB connection.'
            );
        }

        if (
            !response.ok ||
            !Array.isArray(data)
        ) {
            throw Error(
                data.detail ||
                'Explore unavailable'
            );
        }

        exploreItems = data;
        exploreTime = Date.now();

        renderExplore();

    } catch (error) {
        if (
            generation === exploreGeneration &&
            signedInUser === user
        ) {
            status.textContent =
                error.message;
        }
    }
}

// ==========================================
// RENDER EXPLORE CARDS
// ==========================================

function renderExplore() {
    const grid = $('explore-grid');
    const status = $('explore-status');

    const query =
        $('explore-search')
            .value
            .trim()
            .toLowerCase();

    const items = exploreItems.filter(item =>
        String(item.product_name || '')
            .toLowerCase()
            .includes(query)
    );

    grid.replaceChildren();

    status.textContent =
        items.length
            ? `${items.length} unique products`
            : 'No matching products yet.';

    for (const item of items) {
        const card = add(
            grid,
            'button',
            '',
            'history-card'
        );

        card.type = 'button';

        productImage(
            card,
            item.image_url
        );

        add(
            card,
            'strong',
            item.product_name ||
            'Unknown product'
        );

        starRating(card, item.rating);

        const userCount =
            Number(item.user_count) || 0;

        add(
            card,
            'small',
            `${userCount} distinct ${
                userCount === 1
                    ? 'user'
                    : 'users'
            } verified`
        );

        add(
            card,
            'span',
            'Verify product →'
        );

        card.onclick = () => {
            verifyAgain(
                item.product_name,
                status
            );
        };
    }
}

$('explore-search').oninput = renderExplore;

// ==========================================
// INITIALIZE APPLICATION
// ==========================================

setSearchMode('text');

updateToggleLabel();

loadFeaturedProducts();
// INITIALIZE APPLICATION

$('landing').hidden = false;
$('dashboard').hidden = true;

setSearchMode('text');

updateToggleLabel();

loadFeaturedProducts();

// ==========================================
// CAMERA CAPTURE FIX
// ==========================================

let cameraPhotoFile = null;
let cameraCaptureBusy = false;

const originalClearPhoto = clearPhoto;

clearPhoto = function () {
    cameraPhotoFile = null;
    originalClearPhoto();
};

// Clear captured photo when uploading another image

photo.addEventListener('change', () => {
    cameraPhotoFile = null;
});

// ==========================================
// OPEN CAMERA
// ==========================================

openCamera = async function () {

    if ($('go').disabled) return;

    closeCamera();

    const generation = cameraGeneration;
    const video = $('camera-video');
    const capture = $('capture-photo');

    capture.disabled = true;
    $('open-camera').disabled = true;

    $('status').textContent = 'Starting camera...';

    try {

        if (!navigator.mediaDevices?.getUserMedia) {
            throw Error(
                'Camera requires localhost or HTTPS.'
            );
        }

        const stream = await navigator.mediaDevices
            .getUserMedia({
                video: {
                    facingMode: {
                        ideal: facing
                    },
                    width: {
                        ideal: 1280
                    },
                    height: {
                        ideal: 720
                    }
                },
                audio: false
            });

        if (generation !== cameraGeneration) {
            stream.getTracks().forEach(t => t.stop());
            return;
        }

        cameraStream = stream;

        video.autoplay = true;
        video.muted = true;
        video.playsInline = true;

        $('camera-panel').hidden = false;

        video.srcObject = stream;

        await video.play();

        const deadline = Date.now() + 10000;

        while (
            video.readyState < 2 ||
            !video.videoWidth ||
            !video.videoHeight
        ) {

            if (generation !== cameraGeneration) {
                return;
            }

            if (Date.now() > deadline) {
                throw Error('Camera preview timed out.');
            }

            await new Promise(resolve => {
                setTimeout(resolve, 100);
            });
        }

        if (generation !== cameraGeneration) return;

        capture.disabled = false;

        $('status').textContent =
            'Camera ready. Capture your product photo.';

    } catch (error) {

        if (generation !== cameraGeneration) return;

        closeCamera();

        const messages = {
            NotAllowedError:
                'Allow camera permission in your browser.',

            NotFoundError:
                'No camera detected.',

            NotReadableError:
                'Camera is busy or unavailable.'
        };

        $('status').textContent =
            messages[error.name] || error.message;

    } finally {

        $('open-camera').disabled = false;
    }
};

// ==========================================
// CAMERA CONTROLS
// ==========================================

$('open-camera').onclick = () => {
    openCamera();
};

$('close-camera').onclick = () => {
    closeCamera();
};

$('switch-camera').onclick = () => {

    if (cameraCaptureBusy) return;

    facing = facing === 'environment'
        ? 'user'
        : 'environment';

    openCamera();
};

// ==========================================
// CAPTURE PHOTO
// ==========================================

$('capture-photo').onclick = async () => {

    const video = $('camera-video');

    if (
        cameraCaptureBusy ||
        $('go').disabled
    ) return;

    if (
        !cameraStream ||
        video.readyState < 2 ||
        !video.videoWidth ||
        !video.videoHeight
    ) {

        $('status').textContent =
            'Camera is not ready. Please wait.';

        return;
    }

    cameraCaptureBusy = true;

    const generation = cameraGeneration;

    $('capture-photo').disabled = true;
    $('switch-camera').disabled = true;

    $('status').textContent = 'Capturing photo...';

    try {

        const canvas = document.createElement('canvas');

        const scale = Math.min(
            1,
            1600 / Math.max(
                video.videoWidth,
                video.videoHeight
            )
        );

        canvas.width = Math.round(
            video.videoWidth * scale
        );

        canvas.height = Math.round(
            video.videoHeight * scale
        );

        const ctx = canvas.getContext('2d');

        if (!ctx) {
            throw Error('Unable to create image.');
        }

        ctx.drawImage(
            video,
            0,
            0,
            canvas.width,
            canvas.height
        );

        const blob = await new Promise(
            (resolve, reject) => {

                canvas.toBlob(result => {

                    if (result) {
                        resolve(result);
                    } else {
                        reject(
                            Error('Image capture failed.')
                        );
                    }

                }, 'image/jpeg', 0.92);
            }
        );

        if (generation !== cameraGeneration) return;

        clearPhoto();

        cameraPhotoFile = new File(
            [blob],
            `product-${Date.now()}.jpg`,
            {
                type: 'image/jpeg'
            }
        );

        previewUrl = URL.createObjectURL(
            cameraPhotoFile
        );

        $('preview-image').src = previewUrl;

        $('photo-preview').hidden = false;

        closeCamera();

        $('status').textContent =
            'Photo captured successfully. Click Analyze product.';

    } catch (error) {

        if (generation === cameraGeneration) {
            $('status').textContent =
                error.message;
        }

    } finally {

        cameraCaptureBusy = false;

        $('capture-photo').disabled = !cameraStream;
        $('switch-camera').disabled = false;
    }
};

$('remove-photo').onclick = () => {
    clearPhoto();
};