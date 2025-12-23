// Interactive map with Leaflet
window.VibeMap = (function() {
  let map = null;
  let markers = [];
  let allRestaurants = [];

  // Vilnius, Lithuania coordinates
  const MAP_CENTER = [54.6872,25.2797];
  const ZOOM_LEVEL = 13;

  // Canggu, Bali (kept for reference)
  // const MAP_CENTER = [-8.6481,115.1372];
  // const ZOOM_LEVEL = 14;

  // Initialize map
  async function init() {
    try {
      // Create Leaflet map with zoom controls on the right
      map = L.map('map', {
        zoomControl: false
      }).setView(MAP_CENTER, ZOOM_LEVEL);

      // Add zoom control to top right
      L.control.zoom({
        position: 'topright'
      }).addTo(map);

      // Add Google Maps-style tiles (CartoDB Positron - clean, minimal style)
      L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 20
      }).addTo(map);

      // Load restaurants
      await loadRestaurants();

      // Set up filter change listener
      window.VibeFilters.onFilterChange(handleFilterChange);

      // Position locate button above zoom controls
      setTimeout(() => {
        const zoomControl = document.querySelector('.leaflet-control-zoom');
        if (zoomControl) {
          const rect = zoomControl.getBoundingClientRect();
          const locateBtn = document.getElementById('locate-btn');
          if (locateBtn) {
            locateBtn.style.top = `${rect.top - 40}px`;
          }
        }
      }, 100);
    } catch (error) {
      console.error('Failed to initialize map:', error);
      throw error;
    }
  }

  // Load restaurants from API
  async function loadRestaurants(vibeFilters = []) {
    try {
      const restaurants = await window.VibeAPI.getRestaurants(vibeFilters);

      // Store all restaurants for filtering
      if (vibeFilters.length === 0) {
        allRestaurants = restaurants;
      }

      // Clear existing markers
      clearMarkers();

      // Add markers for each restaurant
      restaurants.forEach(restaurant => {
        addMarker(restaurant);
      });

      // Recenter map to show filtered restaurants
      if (restaurants.length > 0 && vibeFilters.length > 0) {
        recenterMap(restaurants);
      } else if (vibeFilters.length === 0) {
        // Reset to default center when no filters
        map.setView(MAP_CENTER, ZOOM_LEVEL);
      }

      // Update result count
      window.VibeFilters.updateResultCount(restaurants.length);

      console.log(`Displayed ${restaurants.length} restaurants on map`);
    } catch (error) {
      console.error('Failed to load restaurants:', error);
      throw error;
    }
  }

  // Recenter map to the epicenter of filtered restaurants
  function recenterMap(restaurants) {
    if (restaurants.length === 0) return;

    // Calculate average latitude and longitude
    let totalLat = 0;
    let totalLng = 0;

    restaurants.forEach(restaurant => {
      totalLat += restaurant.latitude;
      totalLng += restaurant.longitude;
    });

    const centerLat = totalLat / restaurants.length;
    const centerLng = totalLng / restaurants.length;

    // Calculate appropriate zoom level based on spread
    let maxDistance = 0;
    restaurants.forEach(restaurant => {
      const distance = Math.sqrt(
        Math.pow(restaurant.latitude - centerLat, 2) +
        Math.pow(restaurant.longitude - centerLng, 2)
      );
      maxDistance = Math.max(maxDistance, distance);
    });

    // Determine zoom level based on spread
    let zoomLevel = ZOOM_LEVEL;
    if (maxDistance < 0.005) {
      zoomLevel = 16; // Very close together
    } else if (maxDistance < 0.01) {
      zoomLevel = 15;
    } else if (maxDistance < 0.02) {
      zoomLevel = 14;
    } else {
      zoomLevel = 13;
    }

    // Smoothly pan and zoom to new center
    map.flyTo([centerLat, centerLng], zoomLevel, {
      duration: 1.0
    });
  }

  // Add a marker for a restaurant
  function addMarker(restaurant) {
    // Determine marker color based on primary vibe
    const markerColor = getMarkerColor(restaurant);
    const rating = restaurant.rating ? restaurant.rating.toFixed(1) : 'N/A';

    // Create custom icon with rating inside and label above
    const icon = L.divIcon({
      className: 'custom-marker',
      html: `
        <div class="marker-container" style="display: flex; flex-direction: column; align-items: center;">
          <span class="marker-label">${restaurant.name}</span>
          <div class="marker-pin" style="background-color: ${markerColor}">
            <span class="marker-rating">${rating}</span>
          </div>
        </div>
      `,
      iconSize: [null, null],
      iconAnchor: [8, 16],
      popupAnchor: [0, -16]
    });

    // Create marker
    const marker = L.marker([restaurant.latitude, restaurant.longitude], { icon })
      .addTo(map)
      .bindPopup(() => createPopupContent(restaurant), {
        maxWidth: 280,
        className: 'restaurant-popup'
      });

    // Store restaurant data with marker for popup updates
    marker.restaurantData = restaurant;

    // Bring marker to front when clicked
    marker.on('click', function() {
      this.bringToFront();
    });

    markers.push(marker);
  }

  // Get marker color based on restaurant's vibe - distributed for variety
  function getMarkerColor(restaurant) {
    if (!restaurant.vibes || restaurant.vibes.length === 0) {
      return '#95A5A6'; // Default gray
    }

    // Use restaurant ID to deterministically select a vibe from available vibes
    // This ensures consistent colors but distributes them evenly across the map
    const vibeIndex = restaurant.id % restaurant.vibes.length;
    const selectedVibe = restaurant.vibes[vibeIndex];
    return window.VibeFilters.getVibeColor(selectedVibe.vibe_tag);
  }

  // Create popup content for a restaurant
  function createPopupContent(restaurant) {
    const vibesHTML = restaurant.vibes
      .slice(0, 5) // Show top 5 vibes
      .map((vibe, index) => {
        const color = window.VibeFilters.getVibeColor(vibe.vibe_tag);
        const label = window.VibeFilters.getVibeLabel(vibe.vibe_tag);
        const hasQuote = vibe.all_quotes?.length > 0 || vibe.sample_quote;
        return `
          <span class="vibe-badge ${hasQuote ? 'clickable' : ''}"
                style="background-color: ${color}"
                data-vibe-tag="${vibe.vibe_tag}"
                data-restaurant-id="${restaurant.id}">
            ${label}
          </span>
        `;
      })
      .join('');

    // Get quote based on active filter or best quote
    const activeFilters = window.VibeFilters.getActiveFilters();
    let vibeWithQuote = null;
    let quoteHTML = '';

    // If there's an active filter, try to find a quote for that vibe
    if (activeFilters.length > 0) {
      for (const filterTag of activeFilters) {
        vibeWithQuote = restaurant.vibes.find(v => v.vibe_tag === filterTag && (v.all_quotes?.length > 0 || v.sample_quote));
        if (vibeWithQuote) break;
      }
    }

    // If no filter-specific quote found, get the best available quote
    if (!vibeWithQuote) {
      vibeWithQuote = restaurant.vibes.find(v => v.all_quotes?.length > 0 || v.sample_quote);
    }

    if (vibeWithQuote) {
      let quoteText, highlightKeyword;

      // Randomly select from all_quotes if available, otherwise use sample_quote
      if (vibeWithQuote.all_quotes && vibeWithQuote.all_quotes.length > 0) {
        const randomQuote = vibeWithQuote.all_quotes[Math.floor(Math.random() * vibeWithQuote.all_quotes.length)];
        quoteText = randomQuote.quote;
        highlightKeyword = randomQuote.keyword;
      } else if (vibeWithQuote.sample_quote) {
        quoteText = vibeWithQuote.sample_quote;
        highlightKeyword = vibeWithQuote.highlight_keyword;
      }

      if (quoteText) {
        // Bold the highlight keyword if available
        if (highlightKeyword) {
          const regex = new RegExp(`\\b(${highlightKeyword})\\b`, 'gi');
          quoteText = quoteText.replace(regex, '<strong>$1</strong>');
        }

        quoteHTML = `<blockquote class="sample-quote" id="quote-${restaurant.id}">"${quoteText}"</blockquote>`;
      }
    }

    // If no quote found, show placeholder
    if (!quoteHTML) {
      quoteHTML = `<blockquote class="sample-quote" id="quote-${restaurant.id}" style="opacity: 0.5;">Click a vibe tag to see a quote</blockquote>`;
    }

    const ratingHTML = restaurant.rating
      ? `<div class="rating">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" aria-hidden="true" role="presentation" focusable="false" style="display: inline-block; height: 12px; width: 12px; fill: currentcolor; vertical-align: middle;">
            <path fill-rule="evenodd" d="m15.1 1.58-4.13 8.88-9.86 1.27a1 1 0 0 0-.54 1.74l7.3 6.57-1.97 9.85a1 1 0 0 0 1.48 1.06l8.62-5 8.63 5a1 1 0 0 0 1.48-1.06l-1.97-9.85 7.3-6.57a1 1 0 0 0-.55-1.73l-9.86-1.28-4.12-8.88a1 1 0 0 0-1.82 0z"></path>
          </svg>
          ${restaurant.rating.toFixed(2)}${restaurant.user_ratings_total ? ` (${restaurant.user_ratings_total})` : ''}
        </div>`
      : '';

    // Create popup container
    const popupContainer = document.createElement('div');

    // Parse place types intelligently - prioritize cafe/bakery
    let placeTypeText = 'Cafe';
    if (restaurant.place_types) {
      const types = restaurant.place_types.toLowerCase();
      if (types.includes('bakery')) {
        placeTypeText = 'Bakery';
      } else if (types.includes('cafe')) {
        placeTypeText = 'Cafe';
      } else if (types.includes('coffee')) {
        placeTypeText = 'Coffee Shop';
      } else if (types.includes('restaurant')) {
        placeTypeText = 'Restaurant';
      }
    }

    popupContainer.innerHTML = `
      <div class="popup-carousel" id="carousel-${restaurant.id}">
        <div class="loading-photos">Loading photos...</div>
      </div>
      <div class="popup-content">
        <div class="popup-header">
          <div class="popup-title-group">
            <h3 class="popup-title">${restaurant.name}</h3>
            <div class="popup-meta">
              <div class="place-type">${placeTypeText}</div>
            </div>
          </div>
          ${ratingHTML}
        </div>
        <div class="popup-vibes">${vibesHTML}</div>
        ${quoteHTML}
        <a href="${restaurant.google_maps_url}" target="_blank" class="google-maps-link">
          View on Google Maps →
        </a>
      </div>
    `;

    // Add click handlers to vibe badges with quote cycling
    const quoteIndices = {}; // Track current quote index for each vibe
    const vibeBadges = popupContainer.querySelectorAll('.vibe-badge.clickable');
    vibeBadges.forEach(badge => {
      badge.addEventListener('click', (e) => {
        e.stopPropagation();
        const vibeTag = badge.getAttribute('data-vibe-tag');
        const restaurantId = badge.getAttribute('data-restaurant-id');

        // Find the vibe data
        const vibe = restaurant.vibes.find(v => v.vibe_tag === vibeTag);
        if (!vibe) return;

        // Initialize quote index for this vibe if not exists
        if (quoteIndices[vibeTag] === undefined) {
          quoteIndices[vibeTag] = 0;
        }

        // Get the next quote for this vibe (cycling through available quotes)
        let quoteText, highlightKeyword;
        if (vibe.all_quotes && vibe.all_quotes.length > 0) {
          const currentIndex = quoteIndices[vibeTag];
          const quote = vibe.all_quotes[currentIndex];
          quoteText = quote.quote;
          highlightKeyword = quote.keyword;

          // Move to next quote (cycle back to 0 if at end)
          quoteIndices[vibeTag] = (currentIndex + 1) % vibe.all_quotes.length;
        } else if (vibe.sample_quote) {
          quoteText = vibe.sample_quote;
          highlightKeyword = vibe.highlight_keyword;
        }

        if (quoteText) {
          // Bold the highlight keyword if available
          if (highlightKeyword) {
            const regex = new RegExp(`\\b(${highlightKeyword})\\b`, 'gi');
            quoteText = quoteText.replace(regex, '<strong>$1</strong>');
          }

          // Update the quote
          const quoteElement = popupContainer.querySelector(`#quote-${restaurantId}`);
          if (quoteElement) {
            quoteElement.innerHTML = `"${quoteText}"`;
            quoteElement.style.opacity = '1';
          }
        }
      });
    });

    // Load photos asynchronously
    loadRestaurantPhotos(restaurant.id, popupContainer);

    return popupContainer;
  }

  // Load restaurant photos asynchronously
  async function loadRestaurantPhotos(restaurantId, popupContainer) {
    try {
      const restaurant = await window.VibeAPI.getRestaurant(restaurantId);
      const carouselContainer = popupContainer.querySelector(`#carousel-${restaurantId}`);

      if (!carouselContainer) return;

      if (restaurant.photos && restaurant.photos.length > 0) {
        const photos = restaurant.photos.slice(0, 9); // Show up to 9 photos

        // Create carousel HTML
        const imagesHTML = photos
          .map(photo => `<img src="${photo.url}" alt="${restaurant.name}" class="carousel-image">`)
          .join('');

        // Create dots HTML
        const dotsHTML = photos.map((_, index) =>
          `<span class="carousel-dot ${index === 0 ? 'active' : ''}" data-index="${index}"></span>`
        ).join('');

        carouselContainer.innerHTML = `
          <button class="carousel-nav carousel-prev" data-carousel-id="${restaurantId}">‹</button>
          <button class="carousel-nav carousel-next" data-carousel-id="${restaurantId}">›</button>
          <div class="carousel-images" id="carousel-images-${restaurantId}">
            ${imagesHTML}
          </div>
          <div class="carousel-dots" id="carousel-dots-${restaurantId}">
            ${dotsHTML}
          </div>
        `;

        // Initialize carousel functionality
        initCarousel(restaurantId, photos.length);
      } else {
        carouselContainer.innerHTML = '<div class="no-photos">No photos available</div>';
      }
    } catch (error) {
      console.error('Error loading photos:', error);
      const carouselContainer = popupContainer.querySelector(`#carousel-${restaurantId}`);
      if (carouselContainer) {
        carouselContainer.innerHTML = '<div class="no-photos">Failed to load photos</div>';
      }
    }
  }

  // Initialize carousel navigation
  function initCarousel(restaurantId, photoCount) {
    let currentIndex = 0;

    const imagesContainer = document.getElementById(`carousel-images-${restaurantId}`);
    const dotsContainer = document.getElementById(`carousel-dots-${restaurantId}`);
    const prevBtn = document.querySelector(`.carousel-prev[data-carousel-id="${restaurantId}"]`);
    const nextBtn = document.querySelector(`.carousel-next[data-carousel-id="${restaurantId}"]`);

    if (!imagesContainer || !dotsContainer || !prevBtn || !nextBtn) return;

    const dots = dotsContainer.querySelectorAll('.carousel-dot');

    function updateCarousel() {
      // Move images
      imagesContainer.style.transform = `translateX(-${currentIndex * 100}%)`;

      // Update dots
      dots.forEach((dot, index) => {
        dot.classList.toggle('active', index === currentIndex);
      });

      // Update button states
      prevBtn.classList.toggle('disabled', currentIndex === 0);
      nextBtn.classList.toggle('disabled', currentIndex === photoCount - 1);
    }

    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (currentIndex > 0) {
        currentIndex--;
        updateCarousel();
      }
    });

    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (currentIndex < photoCount - 1) {
        currentIndex++;
        updateCarousel();
      }
    });

    // Initial state
    updateCarousel();
  }

  // Clear all markers from map
  function clearMarkers() {
    markers.forEach(marker => {
      map.removeLayer(marker);
    });
    markers = [];
  }

  // Handle filter change
  async function handleFilterChange(activeFilters) {
    console.log('Active filters:', activeFilters);

    // Store currently open popup if any
    let openPopup = null;
    let openRestaurantId = null;

    markers.forEach(marker => {
      if (marker.isPopupOpen()) {
        openPopup = marker.getPopup();
        openRestaurantId = marker.restaurantData.id;
      }
    });

    await loadRestaurants(activeFilters);

    // If there was an open popup, try to reopen it if the restaurant still exists
    if (openRestaurantId) {
      const markerToReopen = markers.find(m => m.restaurantData.id === openRestaurantId);
      if (markerToReopen) {
        // Update popup content with new filter-specific quote
        markerToReopen.setPopupContent(createPopupContent(markerToReopen.restaurantData));
        markerToReopen.openPopup();
      }
    }
  }

  // Locate user and center map on their position
  function locateUser() {
    if (!map) {
      console.error('Map not initialized');
      return;
    }

    const btn = document.getElementById('locate-btn');

    // Visual feedback (pulse effect)
    if (btn) {
      btn.style.transform = "scale(0.9)";
      setTimeout(() => btn.style.transform = "scale(1)", 200);
    }

    // Trigger geolocation
    map.locate({setView: true, maxZoom: 16});

    // Handle successful location
    map.once('locationfound', function(e) {
      const radius = e.accuracy / 2;

      // Add a pulsing blue dot for the user
      L.circleMarker(e.latlng, {
        radius: 8,
        fillColor: "#4285F4",
        color: "#fff",
        weight: 2,
        opacity: 1,
        fillOpacity: 1
      }).addTo(map)
        .bindPopup("You are here")
        .openPopup();

      // Add accuracy circle (optional)
      L.circle(e.latlng, radius, {
        color: '#4285F4',
        fillColor: '#4285F4',
        fillOpacity: 0.1,
        weight: 1
      }).addTo(map);

      console.log('Location found:', e.latlng, 'Accuracy:', radius.toFixed(0), 'meters');
    });

    // Handle errors (e.g., user denied permission)
    map.once('locationerror', function(e) {
      console.error('Location error:', e.message);
      alert("Could not access your location. Please check your browser settings.");
    });
  }

  // Public API
  return {
    init,
    locateUser
  };
})();

// Expose locateUser globally for the HTML button
window.locateUser = function() {
  if (window.VibeMap && window.VibeMap.locateUser) {
    window.VibeMap.locateUser();
  }
};
