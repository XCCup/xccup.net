<template>
  <div style="height: 100%; width: 100%" class="darken-map">
    <l-map :zoom="7" :center="[50.143, 7.146]">
      <l-tile-layer
        :url="url"
        :attribution="tileOptions.attribution"
        :max-zoom="tileOptions.maxZoom"
      ></l-tile-layer>
      <template
        v-for="({ id, fixes, name, distance }, index) in liveData"
        :key="id"
      >
        <l-polyline
          v-if="fixes.length > 1"
          :lat-lngs="fixes.map((fix) => [fix.lat, fix.lon])"
          :color="ADDITIONAL_COLORS[index % ADDITIONAL_COLORS.length]"
        />
        <l-circle-marker
          :lat-lng="[fixes.at(-1)?.lat ?? 0, fixes.at(-1)?.lon ?? 0]"
          :radius="6"
          :stroke="true"
          :weight="1"
          :fill-opacity="0.8"
          :fill-color="ADDITIONAL_COLORS[index % ADDITIONAL_COLORS.length]"
          color="#fff"
        >
          <l-tooltip :options="{ permanent: true }">
            <b>{{ name }}</b>
            <span v-if="distance != null">
              · {{ Math.floor(distance) }} km</span
            >
            <span v-if="fixes.at(-1)?.altitude != null">
              · {{ fixes.at(-1)?.altitude }} m</span
            >
            <br />Stand
            {{
              new Date(
                fixes[fixes.length - 1].timestamp * 1000
              ).toLocaleTimeString("de-DE")
            }}
          </l-tooltip>
        </l-circle-marker>
      </template>
    </l-map>
    <div
      v-if="liveData?.length === 0"
      class="live-status bg-body text-body rounded px-3 py-2 shadow-sm"
      role="status"
    >
      {{
        unavailable
          ? "Live-Daten sind gerade nicht verfügbar."
          : "Derzeit keine Live-Flüge."
      }}
    </div>
  </div>
</template>

<script setup lang="ts">
import ApiService from "@/services/ApiService";
import "leaflet/dist/leaflet.css";
import "leaflet-gesture-handling/dist/leaflet-gesture-handling.css";
import { ref, onUnmounted, onMounted } from "vue";
import { setWindowName } from "@/helper/utils";
import { ADDITIONAL_COLORS } from "@/common/Constants";
import { tileOptions } from "@/config/mapbox";
import {
  LMap,
  LTileLayer,
  LPolyline,
  LTooltip,
  LCircleMarker,
} from "@vue-leaflet/vue-leaflet";

type LiveData = {
  id: string;
  name: string;
  distance?: number;
  fixes: {
    lon: number;
    lat: number;
    timestamp: number;
    altitude?: number;
  }[];
};

const unavailable = ref(false);
const liveData = ref<null | LiveData[]>(null);

const token = import.meta.env.VITE_MAPBOX_API_KEY;
const url = `https://api.mapbox.com/styles/v1/${tileOptions.id}/tiles/{z}/{x}/{y}@2x?access_token=${token}`;

setWindowName("Live Tracking");

let intervalId: ReturnType<typeof setInterval>;
onMounted(() => {
  fetchData();
  intervalId = setInterval(fetchData, 60_000);
});
onUnmounted(() => clearInterval(intervalId));

async function fetchData() {
  try {
    const { data } = await ApiService.getLiveFlights();
    liveData.value = data;
    unavailable.value = false;
  } catch {
    liveData.value = [];
    unavailable.value = true;
  }
}
</script>

<style scoped>
.live-status {
  position: absolute;
  top: 1rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 500;
}
</style>
