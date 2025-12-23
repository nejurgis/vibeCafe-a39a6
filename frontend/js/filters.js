// Vibe filter management
window.VibeFilters = (function() {
  let vibeCategories = [];
  let activeFilters = new Set();
  let onFilterChangeCallback = null;
  let allRestaurants = []; // Store all restaurants for filtering logic

  // Initialize filters
  async function init() {
    try {
      // Fetch vibe categories from API
      vibeCategories = await window.VibeAPI.getVibeCategories();

      // Render filter buttons
      renderFilters();

      // Set up clear button
      setupClearButton();
    } catch (error) {
      console.error('Failed to initialize filters:', error);
      throw error;
    }
  }

  // Render filter toggle buttons
  function renderFilters() {
    const filtersContainer = document.getElementById('filters');

    if (!filtersContainer) {
      console.error('Filters container not found');
      return;
    }

    filtersContainer.innerHTML = '';

    vibeCategories.forEach(vibe => {
      const button = document.createElement('button');
      button.className = 'filter-btn';
      button.dataset.vibeTag = vibe.tag;
      button.style.setProperty('--vibe-color', vibe.color);

      button.innerHTML = `
        <span class="filter-icon"></span>
        <span class="filter-label">${vibe.label}</span>
      `;

      button.addEventListener('click', () => toggleFilter(vibe.tag, button));

      filtersContainer.appendChild(button);
    });
  }

  // Toggle a filter on/off
  async function toggleFilter(vibeTag, buttonElement) {
    if (activeFilters.has(vibeTag)) {
      // Remove filter
      activeFilters.delete(vibeTag);
      buttonElement.classList.remove('active');
    } else {
      // Add filter
      activeFilters.add(vibeTag);
      buttonElement.classList.add('active');
    }

    // Update UI
    updateClearButton();
    updateResultCount();
    await updateFilterVisibility();

    // Notify map to update
    if (onFilterChangeCallback) {
      onFilterChangeCallback(Array.from(activeFilters));
    }
  }

  // Set up clear filters button
  function setupClearButton() {
    const clearButton = document.getElementById('clear-filters');

    if (!clearButton) {
      return;
    }

    clearButton.addEventListener('click', clearAllFilters);
  }

  // Clear all active filters
  async function clearAllFilters() {
    activeFilters.clear();

    // Remove active class from all buttons
    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.classList.remove('active');
    });

    updateClearButton();
    updateResultCount();
    await updateFilterVisibility();

    // Notify map to update
    if (onFilterChangeCallback) {
      onFilterChangeCallback([]);
    }
  }

  // Update filter visibility based on which filters will give results
  async function updateFilterVisibility() {
    if (activeFilters.size === 0) {
      // Show all filters when nothing is selected
      document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.style.display = '';
      });
      return;
    }

    // Fetch all restaurants if not already loaded
    if (allRestaurants.length === 0) {
      allRestaurants = await window.VibeAPI.getRestaurants([]);
    }

    // For each filter button, check if adding it would give results
    document.querySelectorAll('.filter-btn').forEach(btn => {
      const vibeTag = btn.dataset.vibeTag;

      // Always show active filters
      if (activeFilters.has(vibeTag)) {
        btn.style.display = '';
        return;
      }

      // Check if adding this filter to active filters would give any results
      const testFilters = [...activeFilters, vibeTag];
      const wouldHaveResults = allRestaurants.some(restaurant => {
        // Restaurant must have ALL filters in testFilters
        return testFilters.every(filterTag =>
          restaurant.vibes.some(v => v.vibe_tag === filterTag)
        );
      });

      // Hide button if it wouldn't give any results
      btn.style.display = wouldHaveResults ? '' : 'none';
    });
  }

  // Update clear button visibility
  function updateClearButton() {
    const clearButton = document.getElementById('clear-filters');

    if (!clearButton) {
      return;
    }

    if (activeFilters.size > 0) {
      clearButton.style.display = 'block';
    } else {
      clearButton.style.display = 'none';
    }
  }

  // Update result count display
  function updateResultCount(count = null) {
    const resultCountElement = document.getElementById('result-count');

    if (!resultCountElement) {
      return;
    }

    if (count !== null) {
      if (activeFilters.size > 0) {
        resultCountElement.textContent = `${count} spots match your vibe`;
      } else {
        resultCountElement.textContent = `${count} spots in Canggu, Bali`
      }
    }
  }

  // Set callback for filter changes
  function onFilterChange(callback) {
    onFilterChangeCallback = callback;
  }

  // Get active filters
  function getActiveFilters() {
    return Array.from(activeFilters);
  }

  // Get vibe color
  function getVibeColor(vibeTag) {
    const vibe = vibeCategories.find(v => v.tag === vibeTag);
    return vibe ? vibe.color : '#95A5A6';
  }

  // Get vibe label
  function getVibeLabel(vibeTag) {
    const vibe = vibeCategories.find(v => v.tag === vibeTag);
    return vibe ? vibe.label : vibeTag;
  }

  // Programmatically select specific vibes (for mode switching)
  async function selectVibes(vibeTags) {
    // Clear existing filters WITHOUT triggering callback
    activeFilters.clear();
    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.classList.remove('active');
    });

    // Select only the vibes that exist in our categories
    vibeTags.forEach(vibeTag => {
      const button = document.querySelector(`.filter-btn[data-vibe-tag="${vibeTag}"]`);
      if (button) {
        activeFilters.add(vibeTag);
        button.classList.add('active');
      }
    });

    updateClearButton();
    await updateFilterVisibility();

    // Notify map to update ONCE with final filter state
    if (onFilterChangeCallback) {
      onFilterChangeCallback(Array.from(activeFilters));
    }
  }

  // Public API
  return {
    init,
    onFilterChange,
    getActiveFilters,
    updateResultCount,
    getVibeColor,
    getVibeLabel,
    selectVibes,
    clearFilters: clearAllFilters
  };
})();
