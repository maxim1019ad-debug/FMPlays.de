export { TrainSystem } from './TrainSystem';
export type { TrainBoardPrompt, TrainSystemOptions } from './TrainSystem';
export { TrainSim, TRAIN_BOARD_RANGE, TRAIN_CRUISE_SPEED, TRAIN_DWELL_SEC } from './trainSim';
export type { TrainEvent, TrainDirection } from './trainSim';
export { TrainNetwork, TRAIN_HEADWAY_SEC, TRAIN_ROOF_HEIGHT, ROOF_LATERAL_LIMIT } from './trainNetwork';
export type { BoardableTrain, RoofFall, RoofPose, StationDeparture } from './trainNetwork';
export { TrainLineService } from './trainService';
export { TRAIN_MAP_LINES, TRAIN_MAP_STATIONS } from './trainMap';
export type { TrainMapLine, TrainMapStation } from './trainMap';
export { planRouteWithTransit } from './transitPlan';
export type { TransitPlanResult } from './transitPlan';
export {
  createTrainRoute,
  createTrainLines,
  getTrainLine,
  stationPlatformPoint,
  routeCurvatureAt,
  routePoint,
  nearestRouteS,
  forwardDistance,
  TRAIN_TRACK_HALF,
  TRAIN_TRACK_RADIUS,
  TRAIN_INNER_HALF,
  TRAIN_INNER_RADIUS,
  TRAIN_TRACK_Y,
  TRAIN_LINES,
} from './trainRoute';
export type { TrainRoute, TrainStation, RoutePoint, TrainLineDef, TrainLineId } from './trainRoute';
export { TRAIN_CAR_SPEC_ID, TRAIN_CAR_SPACING } from './trainConfig';
