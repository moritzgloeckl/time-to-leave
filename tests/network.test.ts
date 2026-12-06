import { describe, expect, it } from "vitest";
import { buildNetwork } from "@/lib/server/network";

const csv = {
  lines: "LineID;LineText;SortingHelp;Realtime;MeansOfTransport\r\n302;U2;2;1;ptMetro\r\n999;S1;9;0;ptTrainS\r\n",
  stations: "DIVA;PlatformText;Municipality;MunicipalityID;Longitude;Latitude\r\n1;Rathaus;Wien;1;16.35;48.21\r\n2;Karlsplatz;Wien;1;16.37;48.20\r\n3;Schottentor;Wien;1;16.36;48.21\r\n",
  platforms:
    "StopID;DIVA;StopText;Municipality;MunicipalityID;Longitude;Latitude\r\n10;1;Rathaus;Wien;1;16.35;48.21\r\n11;1;Rathaus;Wien;1;16.35;48.21\r\n20;2;Karlsplatz;Wien;1;16.37;48.20\r\n21;2;Karlsplatz;Wien;1;16.37;48.20\r\n30;3;Schottentor;Wien;1;16.36;48.21\r\n31;3;Schottentor;Wien;1;16.36;48.21\r\n",
  routes:
    "LineID;PatternID;StopSeqCount;StopID;Direction\r\n" +
    "302;1;0;30;1\r\n302;1;1;10;1\r\n302;1;2;20;1\r\n" +
    "302;2;0;21;2\r\n302;2;1;11;2\r\n302;2;2;31;2\r\n" +
    "999;1;0;10;1\r\n999;1;1;20;1\r\n",
};

describe("buildNetwork", () => {
  const net = buildNetwork(csv);

  it("only includes lines with Wiener Linien real-time data", () => {
    expect(Object.keys(net.lines)).toEqual(["302"]);
  });

  it("names directions after their terminus", () => {
    expect(net.towards).toEqual({ "302-1": "Karlsplatz", "302-2": "Schottentor" });
  });

  it("groups platforms into stations and skips the terminus of each direction", () => {
    const rathaus = net.stations.find((s) => s.name === "Rathaus")!;
    expect(rathaus.platforms).toEqual([
      { stopId: 10, lineId: 302, dir: "1" },
      { stopId: 11, lineId: 302, dir: "2" },
    ]);
    const karlsplatz = net.stations.find((s) => s.name === "Karlsplatz")!;
    expect(karlsplatz.platforms).toEqual([{ stopId: 21, lineId: 302, dir: "2" }]);
  });
});

describe("wire format", async () => {
  const { compactNetwork, expandNetwork } = await import("@/lib/types");
  it("round-trips", () => {
    const net = buildNetwork(csv);
    expect(expandNetwork(JSON.parse(JSON.stringify(compactNetwork(net))))).toEqual(net);
  });
});
