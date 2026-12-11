CREATE CONSTRAINT `catalog_key` FOR (n:`Catalog`) REQUIRE (n.`id`) IS UNIQUE;
CREATE CONSTRAINT `openingline_key` FOR (n:`OpeningLine`) REQUIRE (n.`id`) IS UNIQUE;
CREATE CONSTRAINT `position_key` FOR (n:`Position`) REQUIRE (n.`key`) IS UNIQUE;
CREATE CONSTRAINT `positionoccurrence_key` FOR (n:`PositionOccurrence`) REQUIRE (n.`id`) IS UNIQUE;
