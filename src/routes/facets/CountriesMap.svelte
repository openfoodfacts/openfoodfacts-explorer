<script lang="ts">
	import { onMount } from 'svelte';

	import DOMPurify from 'isomorphic-dompurify';
	import worldAtlas from 'world-atlas/countries-110m.json' with { type: 'json' };
	import * as topojson from 'topojson-client';
	import * as iso from 'iso-3166-1';

	import { getTaxo } from '#lib/api.js';
	import { _ } from '#lib/i18n/index.js';
	import { equalEarthCrs } from '#lib/map/proj/equal-earth.js';
	import { buildCountryData, countryColorIntensity } from './country-data';

	import type { GeometryCollection, Topology } from 'topojson-specification';
	import type { Country, FacetResponse, Taxonomy } from '@openfoodfacts/openfoodfacts-nodejs';
	import type { Feature, Geometry, Position } from 'geojson';
	import type * as Leaflet from 'leaflet';

	type Props = {
		facet: FacetResponse;
		getValueHref?: (id: string) => string;
	};
	let { facet, getValueHref }: Props = $props();

	const numberFormat = new Intl.NumberFormat();

	type RGB = [number, number, number];

	const rgbToCSS = (rgb: RGB) => `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;

	const THEME = {
		// Choropleth scale
		gradient: {
			start: [94, 163, 157] as RGB, // Teal-400 desaturated
			end: [234, 88, 12] as RGB // Orange-600 saturated
		},
		// Fallback for countries with no data
		noData: {
			fill: '#9ca3af', // Gray-400
			stroke: '#6b7280' // Gray-500
		},
		// Interactive states
		borders: {
			dark: 'rgba(255, 255, 255, 0.4)',
			light: 'rgba(0, 0, 0, 0.35)',
			hoverDark: '#f9fafb', // Gray-50
			hoverLight: '#1f2937' // Gray-800
		}
	};

	/**
	 * Interpolate between two colors in RGB space.
	 * @returns a CSS color string like "rgb(123,45,67)"
	 */
	function rgbInterpolate(startColor: RGB, endColor: RGB, intensity: number): string {
		const interp = (start: number, end: number) => Math.round(start + (end - start) * intensity);
		const r = interp(startColor[0], endColor[0]);
		const g = interp(startColor[1], endColor[1]);
		const b = interp(startColor[2], endColor[2]);
		return `rgb(${r},${g},${b})`;
	}

	/**
	 * Normalize a polygon ring so no two consecutive longitudes jump by >180°.
	 * This prevents Leaflet from drawing lines across the map for features that
	 * cross the antimeridian (Russia, USA/Alaska, Fiji, etc.).
	 */
	function normalizeRing(ring: Position[]): Position[] {
		const out: Position[] = [ring[0].slice()];
		for (let i = 1; i < ring.length; i++) {
			const prev = out[i - 1][0];
			let lng = ring[i][0];
			while (lng - prev > 180) lng -= 360;
			while (prev - lng > 180) lng += 360;
			out.push([lng, ring[i][1]]);
		}
		return out;
	}

	/**
	 * Calls `normalizeRing` on all polygon coordinates in the geometry, if needed.
	 * This is necessary because some countries have polygons that cross the antimeridian.
	 */
	function normalizeCoords(g: Geometry): Geometry {
		if (g.type === 'Polygon') {
			return { ...g, coordinates: g.coordinates.map(normalizeRing) };
		}
		if (g.type === 'MultiPolygon') {
			return {
				...g,
				coordinates: g.coordinates.map((poly) => poly.map(normalizeRing))
			};
		}
		return g;
	}

	// Map configuration
	const MIN_ZOOM = 0;
	const INITIAL_ZOOM = 1;

	// Exclude non-meaningful surfaces
	const EXCLUDED_NUMERIC_IDS = new Set(['010']); // 010 = Antarctica

	// Type assertion to satisfy TypeScript
	const topology = worldAtlas as unknown as Topology;

	// World geometry, with filtering and coordinate normalization applied
	const rawGeoJSON = topojson.feature(topology, topology.objects.countries as GeometryCollection);
	const worldGeoJSON: typeof rawGeoJSON = {
		...rawGeoJSON,
		features: rawGeoJSON.features
			.filter((f) => !EXCLUDED_NUMERIC_IDS.has(String(f.id).padStart(3, '0')))
			.map((f) => ({ ...f, geometry: normalizeCoords(f.geometry) }))
	};

	// Lazy loaded country taxonomy data
	let countryTaxonomy: Taxonomy<Country> | null = $state(null);

	// Lazy loaded Leaflet module
	let L: typeof import('leaflet') | null = $state.raw(null);

	// Map instance and legend control references
	let mapContainer: HTMLElement;
	let mapInstance: Leaflet.Map | null = $state(null);
	let legendControl: Leaflet.Control | null = null;

	let isDark: boolean = $state(false);

	onMount(() => {
		const abortController = new AbortController();

		const mq = window.matchMedia('(prefers-color-scheme: dark)');
		isDark = mq.matches;
		const handleColorSchemeChange = (e: MediaQueryListEvent) => (isDark = e.matches);
		mq.addEventListener('change', handleColorSchemeChange);

		(async () => {
			const leaflet = await import('leaflet'); // Dynamically import Leaflet
			if (abortController.signal.aborted) return; // Component was unmounted
			L = leaflet;

			const abortingFetch: typeof fetch = (input, init) => {
				return fetch(input, { ...init, signal: abortController.signal });
			};

			const taxonomy = await getTaxo<Country>('countries', abortingFetch);
			if (abortController.signal.aborted) return; // Component was unmounted while loading
			countryTaxonomy = taxonomy;
		})().catch((err) => {
			if (err.name === 'AbortError') return;
			console.error('Error creating map:', err);
		});

		return () => {
			abortController.abort();
			mq.removeEventListener('change', handleColorSchemeChange);
			countryTaxonomy = null;
		};
	});

	$effect(() => {
		if (L == null || !mapContainer) return;
		const map = L.map(mapContainer, {
			zoomControl: true,
			minZoom: MIN_ZOOM,
			zoomSnap: 0.1,
			crs: equalEarthCrs(L)
		});
		map.setView([20, 0], INITIAL_ZOOM);
		mapContainer.style.setProperty('background', 'transparent');
		mapInstance = map;

		return () => {
			legendControl?.remove();
			legendControl = null;
			map.off();
			map.remove();
			mapInstance = null;
		};
	});

	// Re-render whenever the map, taxonomy, facet data, or color scheme changes
	$effect(() => {
		if (mapInstance == null || countryTaxonomy == null) return;
		updateMap(mapInstance, countryTaxonomy, isDark);
	});

	/**
	 * Resolve a taxonomy entry to its ISO numeric code, trying both alpha-3 and alpha-2 codes.
	 */
	function resolveNumericId(entry: Country): string | null {
		// Try alpha-3 first, then fall back to alpha-2
		const alpha3 = entry.country_code_3?.en;
		if (alpha3) {
			const info = iso.whereAlpha3(alpha3);
			if (info) return info.numeric.padStart(3, '0');
		}
		const alpha2 = entry.country_code_2?.en;
		if (alpha2) {
			const info = iso.whereAlpha2(alpha2);
			if (info) return info.numeric.padStart(3, '0');
		}
		return null;
	}

	function updateMap(map: Leaflet.Map, taxo: Taxonomy<Country>, dark: boolean) {
		if (L == null) {
			console.warn('`updateMap` called before Leaflet loaded');
			return;
		}

		// Remove existing GeoJSON layers
		map.eachLayer((layer) => {
			if (layer instanceof L!.GeoJSON) map.removeLayer(layer);
		});

		// Remove existing legend
		if (legendControl) {
			legendControl.remove();
			legendControl = null;
		}

		// 1. Build set of known country IDs from taxonomy (controls which features are rendered)
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const knownCountryIds = new Set<string>();
		for (const entry of Object.values(taxo)) {
			const numericId = resolveNumericId(entry);
			if (numericId) knownCountryIds.add(numericId);
		}

		// 2. Build country data from facet tags (controls product counts / choropleth / tooltip data)
		const countryData = buildCountryData(taxo, facet.tags);

		// 3. Handle empty countryData to avoid Math.min([]) = Infinity
		const hasData = countryData.size > 0;
		const productValues = [...countryData.values()].map((d) => d.products);
		const maxProducts = hasData ? Math.max(...productValues, 1) : 1;

		const dataBorder = dark ? THEME.borders.dark : THEME.borders.light;
		const hoverBorder = dark ? THEME.borders.hoverDark : THEME.borders.hoverLight;

		// Only render countries present in the taxonomy
		const filteredGeoJSON = {
			...worldGeoJSON,
			features: worldGeoJSON.features.filter((f) =>
				knownCountryIds.has(String(f.id).padStart(3, '0'))
			)
		};

		const choroplethColor = (intensity: number) =>
			rgbInterpolate(THEME.gradient.start, THEME.gradient.end, intensity);

		const getStyle = (feature: Feature | undefined): Leaflet.PathOptions => {
			const numericId = String(feature?.id).padStart(3, '0');
			const data = countryData.get(numericId);

			if (!data) {
				return {
					fillOpacity: 1,
					weight: 1,
					fillColor: THEME.noData.fill,
					color: THEME.noData.stroke
				};
			}

			const intensity = countryColorIntensity(data.products, maxProducts);
			return {
				fillColor: choroplethColor(intensity),
				color: dataBorder,
				fillOpacity: 1,
				weight: 1
			};
		};

		const geoLayer = L.geoJSON(filteredGeoJSON, {
			style: (feature) => getStyle(feature),
			onEachFeature: (feature, layer) => {
				const numericId = String(feature?.id).padStart(3, '0');
				const data = countryData.get(numericId);
				const pathLayer = layer as Leaflet.Path;

				// Tooltip shown on hover for every country
				const tooltipContent = data
					? `<strong>${DOMPurify.sanitize(data.name)}</strong><br>${numberFormat.format(data.products)} products`
					: DOMPurify.sanitize(feature.properties?.name ?? numericId);

				pathLayer.bindTooltip(tooltipContent, { sticky: true });

				// Hover highlight
				pathLayer.on({
					mouseover(e) {
						const path = e.target as Leaflet.Path;
						path.setStyle({ weight: 2, color: hoverBorder, fillOpacity: 0.75 });
						path.bringToFront();
					},
					mouseout(e) {
						const path = e.target as Leaflet.Path;
						path.setStyle(getStyle(feature));
					}
				});

				// Click popup with full detail (only for countries with data)
				if (data) {
					const popupContent = document.createElement('div');
					const nameEl = document.createElement('strong');
					nameEl.textContent = data.name;
					popupContent.append(nameEl, `: ${numberFormat.format(data.products)} products`);

					if (getValueHref) {
						const link = document.createElement('a');
						link.href = getValueHref(data.id);
						link.className = 'link';
						link.textContent = $_('facets.map_view_products', {
							default: 'View products'
						});
						popupContent.append(document.createElement('br'), link);
					}

					pathLayer.bindPopup(popupContent);

					// Unbind sticky tooltip to avoid stacking
					pathLayer.on({
						popupopen() {
							pathLayer.closeTooltip();
							pathLayer.unbindTooltip();
						},
						popupclose() {
							pathLayer.bindTooltip(tooltipContent, { sticky: true });
						}
					});
				}
			}
		});

		geoLayer.addTo(map);

		// Geographic bounds alone do not capture the widest part of Equal Earth,
		// so fit the projected country coordinates instead of the corner points.
		if (geoLayer.getLayers().length > 0) {
			const points: Leaflet.Point[] = [];
			for (const feature of filteredGeoJSON.features) {
				const geometry = feature.geometry;
				const polygons =
					geometry.type === 'Polygon'
						? [geometry.coordinates]
						: geometry.type === 'MultiPolygon'
							? geometry.coordinates
							: [];
				for (const polygon of polygons) {
					for (const ring of polygon) {
						for (const [lng, lat] of ring) points.push(map.project(L.latLng(lat, lng), 0));
					}
				}
			}
			if (points.length > 0) {
				const bounds = L.bounds(points);
				const size = bounds.getSize();
				const available = map.getSize().subtract(L.point(40, 40));
				const scale = Math.min(available.x / size.x, available.y / size.y);
				const zoom = Math.floor(map.getScaleZoom(scale, 0) * 10) / 10;
				map.setView(map.unproject(bounds.getCenter(), 0), zoom);
			}
		}

		// Add legend
		const legendTitle = DOMPurify.sanitize(
			$_('facets.map_sqrt_legend', { default: 'Products (square-root scale)' })
		);
		const LegendControl = L.Control.extend({
			onAdd() {
				if (L == null) {
					throw new Error('Leaflet not loaded');
				}
				const div = L.DomUtil.create('div', 'countries-map-legend');
				div.innerHTML = `
					<strong>${legendTitle}</strong>
					<div class="countries-map-legend-scale">
						<div class="countries-map-legend-gradient"></div>
						<div class="countries-map-legend-labels">
							<span>${numberFormat.format(maxProducts)}</span>
							<span>${numberFormat.format(Math.round(maxProducts / 4))}</span>
							<span>0</span>
						</div>
					</div>`;
				return div;
			}
		});
		legendControl = new LegendControl({ position: 'bottomright' });
		legendControl.addTo(map);
	}
</script>

<p id="countries-map-description" class="sr-only">
	Interactive choropleth map showing the number of products per country for the selected facet.
</p>

<div
	bind:this={mapContainer}
	class="countries-map mx-auto w-full max-w-3xl"
	style:--gradient-start={rgbToCSS(THEME.gradient.start)}
	style:--gradient-end={rgbToCSS(THEME.gradient.end)}
	role="region"
	aria-label="Country products map"
	aria-describedby="countries-map-description"
></div>

<style>
	.countries-map {
		height: auto;
		min-height: 16rem;
		aspect-ratio: 2.05458 / 1;
	}

	:global(.countries-map-legend) {
		background: white;
		color: #111827;
		padding: 8px 10px;
		font-size: 12px;
		line-height: 1.6;
		border-radius: 4px;
		border: 1px solid rgba(0, 0, 0, 0.2);
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
	}

	:global(.countries-map-legend-gradient) {
		width: 14px;
		border-radius: 2px;
		border: 1px solid rgba(0, 0, 0, 0.15);
		background: linear-gradient(to top, var(--gradient-start), var(--gradient-end));
	}

	@media (prefers-color-scheme: dark) {
		:global(.countries-map-legend) {
			background: #1f2937;
			color: #f9fafb;
			border-color: rgba(255, 255, 255, 0.15);
			box-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
		}
		:global(.countries-map-legend-gradient) {
			border-color: rgba(255, 255, 255, 0.1);
		}
	}

	:global(.countries-map-legend strong) {
		display: block;
		margin-bottom: 6px;
	}
	:global(.countries-map-legend-scale) {
		display: flex;
		align-items: stretch;
		gap: 6px;
		height: 60px;
	}

	:global(.countries-map-legend-labels) {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		font-size: 11px;
	}
</style>
