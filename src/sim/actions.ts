// Player commands. Each takes the current state and returns a new state or an
// error message for the player; the input state is never mutated.

export { type ActionResult } from './commands/core';
export { renameCompany, setLook, readMessage, unreadMessage, readAllMessages, setMailGroup, addTodo, setTodoDone, removeTodo, clearDoneTodos, research, openDecade, setResearchTask } from './commands/company';
export { buildRoom, reshapeRoom, joinRooms, releaseRoom, setRoomType, setRoomHost, setRoomDepartment, renameRoom, placeFurniture, rotateFurniture, moveFurniture, sellFurniture, storeFurniture, placeStored, sellStored, upgradeEquipment, upgradeCost } from './commands/office';
export { drawCable, removeCable, connectStudio } from './commands/cables';
export { buyBoxes, createItem, renameItem, deleteItem, placeItem, clearShelf, setItemPrice, setRestock } from './commands/merch';
export { hire, renewContract, endContract, giveParkingBay, takeParkingBay, sendOnTraining, sendToTalentProgramme, promote, promoteGrade, fire, callMeeting, throwParty, setMonthlyMeeting, setMeetingMinutes, callChannelMeeting, setMonthlyChannelMeeting, setChannelMeetingMinutes, setMeetingRoom, setChannelMeetingRoom, endStrike, assignDesk, seatGroup, seatTeams, matchPoachOffer, declinePoachOffer, grantRaise, declineRaise, poachHost, agreeRivalHost, hireTemp, setAutomation, endTemp, coachHost, setBackupHost, setSalesJob, setBrands, setCommercials, acceptCommercial, hireFlexWorker, letFlexWorkerGo, placeFlexWorker, setFlexFocus } from './commands/staff';
export { placeRightsBid, withdrawRightsBid, buyLicense, takeOverLicense, takeOverRival, upgradeTransmitter, dropLicense, type ChannelInput, createChannel, closeChannel, updateChannel, setChannelManager, setChannelEngineer, startJinglePack, startShowJingles, setAdMinutes } from './commands/channels';
export { type ShowInput, createShow, updateShow, deleteShow, startTvJingle, revampShow, rewriteShow, rewriteGain, nextRewrite, swapSegments, swapGain, nextSwap, defaultSegments, setShowSwitches, callBrainstorm, scheduleShow, setShowTone, settleCase, sueRival } from './commands/shows';
export { sellShow, letStudio, buyOut } from './commands/deals';
export { acceptOffer, cancelContract, chooseMakegood, renegotiateContract, declineOffer, titlePrice, rightsPrice, airingPrice, buyTitle, buyRecords, recordsPrice, discardTitle, buyRights, placeBid, withdrawBid } from './commands/content';
export { signStudio, endStudio } from './commands/filmStudios';
export { signSeason, endSeason, orderSeason, orderShow, cancelOrder, buyCompany } from './commands/productions';
export { type CampaignInput, startCampaign, openSocialAccount, closeSocialAccount, campaignBlocker, targetRegions, setCampaignBudget, stopCampaign, acceptProposal, declineProposal, planEvent, cancelEvent, bookThemeWeek, cancelThemeWeek } from './commands/marketing';
export { buyNewsVan, sellNewsVan, assignVan, buyDeliveryVan, sellDeliveryVan, setDeliveryRuns } from './commands/vans';
export { setClerkTask } from './commands/staff';
export { buyExecHelicopter, buyHelicopter, sellExecHelicopter, sellHelicopter } from './commands/helicopter';
export { assignToStory, breakIn, setAutoBreak } from './commands/breaking';
export { answerDilemma } from './commands/dilemmas';
export { startInvestigation, setInvestigationShow, setInvestigationPublish, dropInvestigation } from './commands/investigations';
export { openStreaming, setStreamingPrice, closeStreaming, takeLoan, repayLoan } from './commands/money';
