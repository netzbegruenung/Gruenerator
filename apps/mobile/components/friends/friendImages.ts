import { type FriendId } from '@gruenerator/contracts';
import { type FriendPoseOf } from '@gruenerator/shared/agents';
import groalaBlinzelt from '@gruenerator/shared/assets/friends/groala-blinzelt.webp';
import groalaJubelt from '@gruenerator/shared/assets/friends/groala-jubelt.webp';
import groalaKopf from '@gruenerator/shared/assets/friends/groala-kopf.webp';
import groalaRuhe from '@gruenerator/shared/assets/friends/groala-ruhe.webp';
import groalaSchaut from '@gruenerator/shared/assets/friends/groala-schaut.webp';
import groalaSchlaeft from '@gruenerator/shared/assets/friends/groala-schlaeft.webp';
import groalaWinkt from '@gruenerator/shared/assets/friends/groala-winkt.webp';
import soliBlinzelt from '@gruenerator/shared/assets/friends/soli-blinzelt.webp';
import soliFlagge from '@gruenerator/shared/assets/friends/soli-flagge.webp';
import soliHuepft from '@gruenerator/shared/assets/friends/soli-huepft.webp';
import soliJubelt from '@gruenerator/shared/assets/friends/soli-jubelt.webp';
import soliPinsel from '@gruenerator/shared/assets/friends/soli-pinsel.webp';
import soliRuhe from '@gruenerator/shared/assets/friends/soli-ruhe.webp';
import soliWinkt from '@gruenerator/shared/assets/friends/soli-winkt.webp';
import soliZu from '@gruenerator/shared/assets/friends/soli-zu.webp';

/** The pictures of `FRIEND_POSE_BOXES`. */
export const FRIEND_IMAGES: { [F in FriendId]: Record<FriendPoseOf<F>, number> } = {
  assistenz: {
    ruhe: groalaRuhe,
    blinzelt: groalaBlinzelt,
    winkt: groalaWinkt,
    jubelt: groalaJubelt,
    schaut: groalaSchaut,
    kopf: groalaKopf,
    schlaeft: groalaSchlaeft,
  },
  social: {
    ruhe: soliRuhe,
    blinzelt: soliBlinzelt,
    zu: soliZu,
    winkt: soliWinkt,
    jubelt: soliJubelt,
    huepft: soliHuepft,
    pinsel: soliPinsel,
    flagge: soliFlagge,
  },
};
