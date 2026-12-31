// Facts for places already in the catalogue: [venue id, traits, the page that says so]. Nothing else about them changes.
const W = (t) => `https://fr.wikipedia.org/wiki/${t}`;
export const FACTS = [
  ['b90f5ab7-3cf0-4884-8a7e-5433a09fa8fc', 'view sea historic notable', W("Basilique_Notre-Dame-d'Afrique")],
  ['266ecea5-99ba-47ae-b275-e36c08a29f5c', 'garden notable', W("Jardin_d'essai_du_Hamma")],
  ['57e4adf1-0ad8-4e38-9f33-cdb89841aff7', 'art notable', W("Musée_national_des_Beaux-Arts_d'Alger")],
  ['55128c18-bc0e-4652-8521-1f0b7c3c2a7e', 'historic notable', W('Palais_des_Raïs')],
  ['237685f0-5d17-43eb-bac1-7fef21b0fd56', 'historic art', W('Villa_Abd-el-Tif')],
  ['d83c0670-1c2c-43c0-847d-c83ea5c3c1ea', 'art', W("Musée_public_national_d’Art_moderne_et_contemporain_d’Alger")],
  ['4a6f3b9f-5e3a-497c-b5ff-d3594066698f', 'art historic garden', W('Musée_national_des_Antiquités_et_des_Arts_islamiques')],
  ['f17253ed-aebf-4785-951f-316cfe7e8d83', 'historic', W('Dar_Hassan_Pacha')],
  ['e509b6f1-70d1-429e-bfcc-73720b9b0812', 'historic notable', W('Dar_Aziza')],
  ['ae7c695b-395f-4858-b47a-124ad6589380', 'nature', W('Forêt_de_Baïnem')],
  ['c4eb5404-3ff1-49fc-9523-5b2ef5f5c3e6', 'nature', W('Forêt_de_Baïnem')],
  ['db9f948a-13f5-4eb9-b1f8-7582d0a3a022', 'historic notable', W('Tipasa_de_Maurétanie')],
  ['92247900-80a8-43cc-9b42-d72532489152', 'historic notable', W('Mausolée_royal_de_Maurétanie')],
];
