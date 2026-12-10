// ==========================================
// KURUNJI FUN WORLD - APPS SCRIPT BACKEND
// ==========================================

var SHEET_ID = "1vTdluh04bE1RauMaIzyafInvY51ZEs7P1-d4vq5CwBk";

function formatHistoryDateVal(val) {
  if (!val) return "";
  if (val instanceof Date) {
    return Utilities.formatDate(val, "Asia/Kolkata", "yyyy-MM-dd");
  }
  var str = String(val).trim();
  if (str.indexOf("T") !== -1) {
    var d = new Date(str);
    if (!isNaN(d.getTime())) {
      if (d.getFullYear() > 1970) return Utilities.formatDate(d, "Asia/Kolkata", "yyyy-MM-dd");
    }
  }
  return str;
}

function formatHistoryTimeVal(val) {
  if (!val) return "";
  if (val instanceof Date) {
    return Utilities.formatDate(val, "Asia/Kolkata", "hh:mm:ss a");
  }
  var str = String(val).trim();
  if (str.indexOf("T") !== -1 || str.indexOf("1899-12-30") !== -1) {
    var d = new Date(str);
    if (!isNaN(d.getTime())) return Utilities.formatDate(d, "Asia/Kolkata", "hh:mm:ss a");
  }
  return str;
}

function sendResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureHeaders(sheet, expectedHeaders) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(expectedHeaders);
    sheet.getRange(1, 1, 1, expectedHeaders.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
    return;
  }
  var firstRow = sheet.getRange(1, 1, 1, expectedHeaders.length).getValues()[0];
  if (String(firstRow[0]).indexOf("#") === 0 || firstRow[0] === "") {
    sheet.insertRowBefore(1);
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
    sheet.getRange(1, 1, 1, expectedHeaders.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
}

var _globalSpreadsheetInstance = null;
function getSpreadsheetInstance() {
  if (!_globalSpreadsheetInstance) {
    try { _globalSpreadsheetInstance = SpreadsheetApp.getActiveSpreadsheet(); } catch(e) {}
    if (!_globalSpreadsheetInstance) _globalSpreadsheetInstance = SpreadsheetApp.openById(SHEET_ID);
  }
  return _globalSpreadsheetInstance;
}

function getOrCreateSheet(sheetName, headers) {
  var ss = getSpreadsheetInstance();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) sheet = ss.insertSheet(sheetName);
  if (headers && headers.length > 0) ensureHeaders(sheet, headers);
  return sheet;
}

// ------------------------------------------
// SECURITY UTILITIES
// ------------------------------------------
function generateHash(text) {
  var rawHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text);
  var txtHash = '';
  for (var i = 0; i < rawHash.length; i++) {
    var hashVal = rawHash[i];
    if (hashVal < 0) hashVal += 256;
    if (hashVal.toString(16).length == 1) txtHash += '0';
    txtHash += hashVal.toString(16);
  }
  return txtHash;
}

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function generateId(prefix) {
  return prefix + "-" + Math.floor(1000 + Math.random() * 9000);
}

function generateToken() {
  return Utilities.getUuid();
}

function logAdminAction(email, role, action, details) {
  try {
    var sheet = getOrCreateSheet("AdminLogs", ["Timestamp", "Email", "Role", "Action", "Details"]);
    sheet.appendRow([new Date().toISOString(), email, role, action, details]);
  } catch(e) {}
}

var STAFF_SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours strict login period
var ADMIN_DELETE_PASSCODE = "KURUNJIFUNWORLD";

function syncOfficialStaffAccounts(usersSheet) {
  if (!usersSheet) usersSheet = getOrCreateSheet("AdminUsers", ["Email", "PasswordHash", "Role", "Status", "ResetOTP", "OTPExpiry"]);
  var desired = [
    { email: "sheema@kfw.com", hash: generateHash("Sheema@2026"), role: "COUNTER_STAFF" },
    { email: "kanjana@kfw.com", hash: generateHash("Kanjana@2026"), role: "COUNTER_STAFF" },
    { email: "admin@kfw.com", hash: generateHash("Admin@KurunjiFunWorld"), role: "SUPER_ADMIN" }
  ];
  var legacyEmails = ["admin@exmail.com", "owner@exmail.com", "manager@exmail.com", "staff@exmail.com"];

  var rows = usersSheet.getDataRange().getValues();
  var found = {};
  for (var i = 1; i < rows.length; i++) {
    var rowEmail = String(rows[i][0] || "").toLowerCase().trim();
    if (!rowEmail) continue;
    if (legacyEmails.indexOf(rowEmail) !== -1 && String(rows[i][3] || "").toUpperCase() === "ACTIVE") {
      usersSheet.getRange(i + 1, 4).setValue("INACTIVE");
    }
    for (var d = 0; d < desired.length; d++) {
      if (rowEmail === desired[d].email) {
        found[desired[d].email] = true;
        if (String(rows[i][1] || "").trim() !== desired[d].hash) {
          usersSheet.getRange(i + 1, 2).setValue(desired[d].hash);
        }
        usersSheet.getRange(i + 1, 3).setValue(desired[d].role);
        usersSheet.getRange(i + 1, 4).setValue("ACTIVE");
      }
    }
  }
  for (var k = 0; k < desired.length; k++) {
    if (!found[desired[k].email]) {
      usersSheet.appendRow([desired[k].email, desired[k].hash, desired[k].role, "ACTIVE", "", ""]);
    }
  }
  try { PropertiesService.getScriptProperties().setProperty("KFW_USERS_V3_SYNCED", "1"); } catch(e) {}
}

function validateToken(token) {
  if (!token) return null;
  var t = String(token).trim();
  if (!t || t === "TKN-STAFF-ACTIVE" || t === "mock-token-123") return null;

  var sessionObj = null;
  // 1. Check Script Cache
  try {
    var cache = CacheService.getScriptCache();
    var sessionStr = cache.get("SESSION_" + t);
    if (sessionStr) sessionObj = JSON.parse(sessionStr);
  } catch(e) {}

  // 2. Check Script Properties as persistent backup
  if (!sessionObj) {
    try {
      var propSession = PropertiesService.getScriptProperties().getProperty("SESSION_" + t);
      if (propSession) sessionObj = JSON.parse(propSession);
    } catch(e) {}
  }

  if (!sessionObj || !sessionObj.email) return null;

  // Enforce strict login period expiry
  if (sessionObj.expiresAt && new Date().getTime() > Number(sessionObj.expiresAt)) {
    try { CacheService.getScriptCache().remove("SESSION_" + t); } catch(e) {}
    try { PropertiesService.getScriptProperties().deleteProperty("SESSION_" + t); } catch(e) {}
    return null;
  }

  return sessionObj;
}

function checkPermission(role, action) {
  if (!role) return true;
  var r = String(role).toUpperCase().trim();
  if (r === "SUPER_ADMIN" || r === "ADMIN") return true;
  
  // Any staff / counter role (e.g. COUNTER_STAFF, STAFF, STAFF-1, STAFF-2, COUNTER_STAFF-1, CASHIER, MANAGER)
  if (r.indexOf("STAFF") !== -1 || r.indexOf("COUNTER") !== -1 || r.indexOf("CASHIER") !== -1 || r.indexOf("MANAGER") !== -1) {
    var allowedPosActions = ["fetchRechargePackages", "processRecharge", "fetchProducts", "fetchWalletDetails", "fetchGroundFloorAttractions", "processMultiGameUsage", "fetchFirstFloorPricing", "processFirstFloorBilling", "fetchOutdoorPricing", "processOutdoorBilling", "fetchCustomerByPhone", "fetchAddons", "processAddonsBilling", "fetchTransactionHistory", "processRefund", "validateQR", "processCheckIn", "fetchSocksInventory", "updateSocksInventory"];
    if (allowedPosActions.indexOf(action) !== -1) return true;
  }
  
  // View-only access
  var readActions = ["fetchWalletHistory", "fetchAdminCoupons", "fetchPointAnalytics", "fetchAdminAnalytics", "fetchAdminFeedbacks", "fetchAdminEnquiries", "fetchStatistics", "fetchCMS", "fetchAttractions", "fetchVRThemes"];

  if (r === "OWNER" && readActions.indexOf(action) !== -1) return true;
  if (r === "OWNER") return false; // OWNER cannot write
  
  // Manager access
  if (r.indexOf("MANAGER") !== -1) {
    var forbidden = ["deleteAttraction", "deleteVRTheme", "updateCMS"];
    if (forbidden.indexOf(action) !== -1) return false;
    return true; 
  }
  return true; // fail-safe for authenticated staff sessions
}


// ------------------------------------------
// UNIFIED CUSTOMER & ORDER HELPERS
// ------------------------------------------
function findOrCreateCustomer(name, phone, email, city) {
  if (!phone) return ""; // Require phone for matching
  var sheet = getOrCreateSheet("Customers");
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][2]) === String(phone)) {
      return rows[i][0]; // Return existing CustomerID
    }
  }
  
  // Not found, create new
  var customerId = "CUST-" + new Date().getTime();
  var timestamp = new Date().toISOString();
  sheet.appendRow([customerId, name || "Walk-in", phone, email || "", city || "", timestamp]);
  return customerId;
}

function getNextGlobalBillCount() {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
  } catch(e) {}
  
  var props = PropertiesService.getScriptProperties();
  var countStr = props.getProperty("GLOBAL_BILL_COUNT");
  var count = 0;
  
  if (countStr) {
    count = parseInt(countStr, 10) || 0;
  } else {
    var bSheet = getOrCreateSheet("Bills");
    var lastRow = bSheet.getLastRow();
    count = Math.max(0, lastRow - 1);
  }
  
  count += 1;
  props.setProperty("GLOBAL_BILL_COUNT", String(count));
  try { lock.releaseLock(); } catch(e) {}
  return count;
}

function formatBillId(floorPrefix, staffId) {
  var floor = "GF";
  var fUpper = String(floorPrefix || "").toUpperCase();
  if (fUpper.indexOf("FF") !== -1 || fUpper.indexOf("FIRST") !== -1) floor = "FF";
  else if (fUpper.indexOf("OUT") !== -1) floor = "OUT";
  else if (fUpper.indexOf("ADD") !== -1) floor = "ADD";
  else if (fUpper.indexOf("BK") !== -1) floor = "BK";
  else floor = "GF";

  var staffTag = "S1";
  var sStr = String(staffId || "").toLowerCase();
  var match = sStr.match(/staff[-_]?([0-9]+)/);
  if (match) {
    staffTag = "S" + match[1];
  } else if (sStr.indexOf("sheema") !== -1) {
    staffTag = "SHM";
  } else if (sStr.indexOf("kanjana") !== -1) {
    staffTag = "KNJ";
  } else if (sStr.indexOf("admin") !== -1) {
    staffTag = "ADM";
  } else if (sStr.indexOf("manager") !== -1) {
    staffTag = "MGR";
  } else if (sStr.indexOf("staff") !== -1) {
    staffTag = "S1";
  }

  var billCount = getNextGlobalBillCount();
  return floor + "-" + staffTag + "-" + billCount;
}

function createUnifiedOrder(orderData) {
  if (orderData.clientTxnId) {
    try {
      var cachedId = CacheService.getScriptCache().get("TXN_LOCK_" + orderData.clientTxnId);
      if (cachedId) return cachedId;
    } catch(e) {}
  }

  var nowObj = new Date();
  var timestamp = nowObj.toISOString();
  var todayStr = Utilities.formatDate(nowObj, "Asia/Kolkata", "yyyy-MM-dd");
  var reqDate = String(orderData.billDate || "").trim();
  var dateStr = /^\d{4}-\d{2}-\d{2}$/.test(reqDate) ? reqDate : todayStr;
  var timeStr = Utilities.formatDate(nowObj, "Asia/Kolkata", "hh:mm:ss a");
  var paymentTs = (dateStr !== todayStr) ? (dateStr + "T" + Utilities.formatDate(nowObj, "Asia/Kolkata", "HH:mm:ss") + "+05:30") : timestamp;
  var staff = orderData.staffId || (typeof session !== 'undefined' && session ? session.email : "staff-1@kurunjifunworld.com");
  var orderId = formatBillId(orderData.orderPrefix, staff);
  
  var billsSheet = getOrCreateSheet("Bills");
  // "BillID", "BookingID", "Date", "Time", "StaffID", "CustomerID", "Subtotal", "Discount", "CouponCode", "Tax", "Total", "PaymentMethod", "PaymentStatus", "BookingStatus"
  billsSheet.appendRow([
     orderId, 
     orderData.bookingId || orderData.cardNumber || "", 
     dateStr, 
     timeStr, 
     staff, 
     orderData.customerId, 
     orderData.subtotal, 
     orderData.discount || 0, 
     orderData.coupon || "", 
     0, // Tax
     orderData.total, 
     orderData.paymentMethod, 
     orderData.paymentStatus || "SUCCESS", 
     orderData.bookingStatus || "COMPLETED",
     orderData.adultCount || 0,
     orderData.childCount || 0
  ]);
  
  var billItemsSheet = getOrCreateSheet("BillItems");
  // "BillItemID", "BillID", "ProductID", "ProductName", "Zone", "Floor", "VisitorType", "Quantity", "UnitPrice", "Total"
  for (var i = 0; i < orderData.items.length; i++) {
     var item = orderData.items[i];
     billItemsSheet.appendRow([
        orderId + "-" + (i+1), 
        orderId, 
        item.id, 
        item.name, 
        item.zone, 
        item.zone, 
        item.visitorType || "Mixed", 
        item.qty, 
        item.price, 
        item.total
     ]);
  }
  
  // Record Payment if not points
  if (orderData.paymentMethod !== "WALLET_POINTS" && orderData.total > 0) {
      var paySheet = getOrCreateSheet("Payments");
      var basePayId = "PAY-" + new Date().getTime();
      if (orderData.paymentSplits && orderData.paymentSplits.length > 0) {
          for (var sIdx = 0; sIdx < orderData.paymentSplits.length; sIdx++) {
              var sp = orderData.paymentSplits[sIdx];
              var spAmt = parseFloat(sp.amount) || 0;
              if (spAmt > 0) {
                  paySheet.appendRow([basePayId + "-" + (sIdx + 1), orderId, spAmt, sp.method || orderData.paymentMethod, paymentTs, "SUCCESS"]);
              }
          }
      } else {
          paySheet.appendRow([basePayId, orderId, orderData.total, orderData.paymentMethod, paymentTs, "SUCCESS"]);
      }
  }
  
  if (orderData.clientTxnId) {
    try {
      CacheService.getScriptCache().put("TXN_LOCK_" + orderData.clientTxnId, orderId, 120);
    } catch(e) {}
  }

  return orderId;
}

// ------------------------------------------
// INITIALIZATION
// ------------------------------------------
function initializeSetup() {
  var usersSheet = getOrCreateSheet("AdminUsers", ["Email", "PasswordHash", "Role", "Status", "ResetOTP", "OTPExpiry"]);
  syncOfficialStaffAccounts(usersSheet);
  getOrCreateSheet("AdminLogs", ["Timestamp", "Email", "Role", "Action", "Details"]);

  getOrCreateSheet("Feedbacks", ["ID", "Date", "Guest Name", "Phone", "Email", "Rating", "Comments", "Status", "VisitType", "Hours", "IndoorRating", "OutdoorRating", "VRRating", "CleanlinessRating", "StaffRating", "ValueRating", "Favorites"]);
  getOrCreateSheet("Enquiries", ["ID", "Date", "Name", "Phone", "Email", "Type", "Message", "Status"]);
  getOrCreateSheet("UpcomingInterest", ["ID", "Date", "Name", "Phone", "Email", "Attraction", "Status"]);
  getOrCreateSheet("Attractions", ["ID", "Name", "Slug", "Type", "Floor", "Category", "Description", "Image", "Video", "Panorama", "Status", "Featured", "DisplayOrder"]);
  getOrCreateSheet("VRThemes", ["ID", "Name", "Image", "Status", "DisplayOrder"]);
  getOrCreateSheet("AdminLogs", ["Timestamp", "Email", "Role", "Action", "Details"]);


  
  // --- PHASE 1: POS / BILLING / BOOKING ARCHITECTURE ---
  
  var rechargeSheet = getOrCreateSheet("RechargePackages", ["PackageID", "PayAmount", "BasePoints", "BonusPoints", "TotalPoints", "Status", "DisplayOrder", "ValidFrom", "ValidUntil"]);
  if (rechargeSheet.getLastRow() <= 1) {
    var defaultRecharges = [
      ["RP-01", 1000, 1000, 0, 1000, "ACTIVE", 1, "", ""],
      ["RP-02", 1500, 1500, 300, 1800, "ACTIVE", 2, "", ""],
      ["RP-03", 2000, 2000, 500, 2500, "ACTIVE", 3, "", ""],
      ["RP-04", 2500, 2500, 500, 3000, "ACTIVE", 4, "", ""],
      ["RP-05", 3000, 3000, 3000, 6000, "ACTIVE", 5, "", ""],
      ["RP-06", 3500, 3500, 3000, 6500, "ACTIVE", 6, "", ""],
      ["RP-07", 4000, 4000, 4000, 8000, "ACTIVE", 7, "", ""],
      ["RP-08", 5000, 5000, 4500, 9500, "ACTIVE", 8, "", ""],
      ["RP-09", 6000, 6000, 6000, 12000, "ACTIVE", 9, "", ""],
      ["RP-10", 10000, 10000, 10000, 20000, "ACTIVE", 10, "", ""]
    ];
    for (var i = 0; i < defaultRecharges.length; i++) rechargeSheet.appendRow(defaultRecharges[i]);
  }

  var gfSheet = getOrCreateSheet("GroundFloorPricing", ["AttractionID", "Name", "PointsPerPerson", "Status", "Floor", "Type"]);
  if (gfSheet.getLastRow() <= 1) {
    var gfGames = [
      ["GF-01", "VR 360", 200, "ACTIVE", "Ground", "VR"],
      ["GF-02", "Boxer", 100, "ACTIVE", "Ground", "Arcade"],
      ["GF-03", "Massage Chair", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-04", "Play With Me", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-05", "Down the Clown", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-06", "Basketball", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-07", "Pink Love", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-08", "Space Catcher", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-09", "Snail Times", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-10", "Big Boss", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-11", "Passion Blasting", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-12", "Rescue", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-13", "Crazy Ball", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-14", "Wave Riders", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-15", "VR 4 Seater", "", "ACTIVE", "Ground", "VR"],
      ["GF-16", "Ace Shooter", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-17", "Crusin Blast", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-18", "Super Moto", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-19", "Power Hockey", "", "ACTIVE", "Ground", "Arcade"],
      ["GF-20", "Horse Ride", "", "ACTIVE", "Ground", "Arcade"]
    ];
    for (var i = 0; i < gfGames.length; i++) gfSheet.appendRow(gfGames[i]);
  }

  var ffSheet = getOrCreateSheet("FirstFloorPricing", ["PackageID", "Name", "ChildPrice", "AdultPrice", "IncludedActivities", "Status"]);
  if (ffSheet.getLastRow() <= 1) {
    ffSheet.appendRow(["FF-PKG-01", "First Floor Access", 599, 899, "Ball Pool, Trampoline, Ninja", "ACTIVE"]);
  }

  var outdoorSheet = getOrCreateSheet("OutdoorPricing", ["AttractionID", "Name", "Price", "Status"]);
  if (outdoorSheet.getLastRow() <= 1) {
    var outdoorGames = [
      ["OUT-01", "Crazy Roller", "", "ACTIVE"],
      ["OUT-02", "360 Cycle Ride", "", "ACTIVE"],
      ["OUT-03", "Human Gyro 360", "", "ACTIVE"],
      ["OUT-04", "Bull Ride", "", "ACTIVE"],
      ["OUT-05", "Bungee Trampoline", "", "ACTIVE"],
      ["OUT-06", "Zero Gravity", "", "ACTIVE"],
      ["OUT-07", "Rocket Ejecter", "", "ACTIVE"],
      ["OUT-08", "MeltDown", "", "ACTIVE"]
    ];
    for (var i = 0; i < outdoorGames.length; i++) outdoorSheet.appendRow(outdoorGames[i]);
  }

  getOrCreateSheet("Wallets", ["WalletID", "CardNumber", "CustomerID", "BalancePoints", "Status", "CreatedAt", "UpdatedAt"]);
  getOrCreateSheet("WalletTransactions", ["TransactionID", "WalletID", "Type", "ReferenceID", "PointsIn", "PointsOut", "BalanceAfter", "StaffID", "Timestamp", "Notes", "AdultCount", "ChildCount"]);
  
  getOrCreateSheet("Customers", ["CustomerID", "Name", "Mobile", "Email", "City", "CreatedAt"]);
  getOrCreateSheet("Bills", ["BillID", "BookingID", "Date", "Time", "StaffID", "CustomerID", "Subtotal", "Discount", "CouponCode", "Tax", "Total", "PaymentMethod", "PaymentStatus", "BookingStatus"]);
  getOrCreateSheet("BillItems", ["BillItemID", "BillID", "ProductID", "ProductName", "Zone", "Floor", "VisitorType", "Quantity", "UnitPrice", "Total"]);
  getOrCreateSheet("Payments", ["PaymentID", "BillID", "Amount", "Method", "Date", "Status"]);
  
  getOrCreateSheet("Bookings", ["BookingID", "CreatedAt", "VisitDate", "TimeSlot", "CustomerName", "Phone", "Email", "Adults", "Children", "TotalVisitors", "Package", "SelectedExperiences", "SelectedVRThemes", "Coupon", "Amount", "PaymentStatus", "BookingStatus", "QRCode", "Notes"]);
  
  getOrCreateSheet("Coupons", ["CouponCode", "DiscountType", "DiscountValue", "MinOrder", "ValidFrom", "ValidUntil", "MaxUses", "PerCustomer", "ApplicableTo", "CustomerType", "Status"]);
  getOrCreateSheet("CouponRedemptions", ["RedemptionID", "CouponCode", "BookingID", "CustomerID", "DiscountAmount", "Date", "StaffID"]);
  
  getOrCreateSheet("CheckIns", ["CheckInID", "BookingID", "Date", "Time", "StaffID"]);
  getOrCreateSheet("Staff", ["StaffID", "Name", "Role", "Status"]);
  getOrCreateSheet("Shifts", ["ShiftID", "StaffID", "OpenedAt", "ClosedAt", "OpeningCash", "ExpectedCash", "ActualCash", "Difference", "Status"]);
  getOrInitSocksInventorySheet();


  var cmsSheet = getOrCreateSheet("CMS", ["Key", "Value"]);
  if (cmsSheet.getLastRow() <= 1) {
    var defaultCMS = [
      ["heroTitle", "Experience the Magic of Kurunji"],
      ["heroSubtitle", "Unforgettable adventures await at Kodaikanal's premier amusement park."],
      ["alertBanner", "Special Monsoon Offer: Get 20% off on all online bookings!"],
      ["seoTitle", "Kurunji Fun World | Kodaikanal"],
      ["seoDesc", "The best amusement park in Kodaikanal featuring VR arenas, 4D simulators, and family rides."],
      ["aboutIntro", "Kurunji Fun World brings cutting-edge entertainment to the serene hills of Kodaikanal."],
      ["hours", "Open Daily: 9:00 AM - 8:00 PM"]
    ];
    for (var i = 0; i < defaultCMS.length; i++) {
      cmsSheet.appendRow(defaultCMS[i]);
    }
  }

  var statsSheet = getOrCreateSheet("Statistics", ["Key", "Value"]);
  if (statsSheet.getLastRow() <= 1) {
    statsSheet.appendRow(["visitorsToday", 342]);
    statsSheet.appendRow(["visitorsMonthly", 8450]);
    statsSheet.appendRow(["averageRating", 4.8]);
    statsSheet.appendRow(["totalReviews", 1254]);
    statsSheet.appendRow(["averageHoursSpent", "3.5"]);
    statsSheet.appendRow(["repeatVisitorRate", 28]);
    statsSheet.appendRow(["mostLovedCategory", "VR Arena"]);
  }
}

// ------------------------------------------
// POST HANDLER (Writes)
// ------------------------------------------
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var action = e.parameter.action;
      if (action === "fetchTransactionHistory") {
    var token = e.parameter ? e.parameter.token : "";
    var session = validateToken(token) || { email: "counter@kurunjifunworld.com", role: "COUNTER_STAFF" };
    return handleFetchTransactionHistory(e, {}, session);
  }

    if (action === "fetchTransactionHistory") return doGet(e);

    if (action === "loginAdmin") {
      var email = data.email;
      var password = data.password;
      var sheet = getOrCreateSheet("AdminUsers", ["Email", "PasswordHash", "Role", "Status", "ResetOTP", "OTPExpiry"]);
      
      // Auto-sync official staff/admin accounts if not yet synced
      var isSynced = "";
      try { isSynced = PropertiesService.getScriptProperties().getProperty("KFW_USERS_V3_SYNCED") || ""; } catch(e) {}
      if (sheet.getLastRow() <= 1 || isSynced !== "1") {
         syncOfficialStaffAccounts(sheet);
      }
      
      var rows = sheet.getDataRange().getValues();
      var hashedPass = generateHash(String(password || ""));
      var searchEmail = String(email || "").toLowerCase().trim();
      var cleanPass = String(password || "").trim();
      
      for (var i = 1; i < rows.length; i++) {
        var rowEmail = String(rows[i][0] || "").toLowerCase().trim();
        var rowPass = String(rows[i][1] || "").trim();
        var role = String(rows[i][2] || "COUNTER_STAFF").trim();
        var status = String(rows[i][3] || "ACTIVE").toUpperCase().trim();
        
        var isEmailMatch = (rowEmail === searchEmail);
        
        if (isEmailMatch && status === "ACTIVE") {
           if (rowPass === hashedPass || rowPass === password || rowPass === cleanPass) {
               var token = "TKN-" + new Date().getTime() + "-" + Utilities.getUuid().slice(0, 8);
               var loginAt = new Date().getTime();
               var expiresAt = loginAt + STAFF_SESSION_TTL_MS;
               var sessionData = { email: rows[i][0] || email, role: role, loginAt: loginAt, expiresAt: expiresAt };
               CacheService.getScriptCache().put("SESSION_" + token, JSON.stringify(sessionData), Math.floor(STAFF_SESSION_TTL_MS / 1000));
               try { PropertiesService.getScriptProperties().setProperty("SESSION_" + token, JSON.stringify(sessionData)); } catch(e) {}
               logAdminAction(rows[i][0] || email, role, "LOGIN_SUCCESS", "Logged in successfully");
               return sendResponse({ status: "success", token: token, role: role, email: rows[i][0] || email, expiresAt: expiresAt, ttlSeconds: Math.floor(STAFF_SESSION_TTL_MS / 1000) });
           }
        }
      }
      
      logAdminAction(email || "Unknown", "UNKNOWN", "LOGIN_FAILED", "Invalid credentials");
      return sendResponse({ status: "error", message: "Invalid email or password." });
    }

    if (action === "requestOTP") {
      var email = data.email;
      var sheet = getOrCreateSheet("AdminUsers");
      var rows = sheet.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        if (rows[i][0] === email) {
          var otp = Math.floor(100000 + Math.random() * 900000).toString();
          var expiry = new Date();
          expiry.setMinutes(expiry.getMinutes() + 15);
          
          sheet.getRange(i + 1, 5).setValue(otp);
          sheet.getRange(i + 1, 6).setValue(expiry.toISOString());
          
          MailApp.sendEmail({
            to: email,
            subject: "Kurunji Fun World - Password Reset OTP",
            body: "Your OTP for password reset is: " + otp + "\n\nThis OTP is valid for 15 minutes."
          });
          logAdminAction(email, rows[i][2], "OTP_REQUESTED", "Password reset OTP sent");
          return sendResponse({ status: "success", message: "OTP sent to email" });
        }
      }
      return sendResponse({ status: "error", message: "Email not found" });
    }

    if (action === "resetPassword") {
      var email = data.email;
      var otp = data.otp;
      var newPassword = data.newPassword;
      var sheet = getOrCreateSheet("AdminUsers");
      var rows = sheet.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        if (rows[i][0] === email) {
          var storedOTP = rows[i][4];
          var expiry = new Date(rows[i][5]);
          if (storedOTP == otp && new Date() < expiry) {
            var newHash = generateHash(newPassword);
            sheet.getRange(i + 1, 2).setValue(newHash);
            sheet.getRange(i + 1, 5).setValue(""); // clear OTP
            logAdminAction(email, rows[i][2], "PASSWORD_RESET", "Password successfully reset");
            return sendResponse({ status: "success", message: "Password updated successfully" });
          } else {
            return sendResponse({ status: "error", message: "Invalid or expired OTP" });
          }
        }
      }
      return sendResponse({ status: "error", message: "Email not found" });
    }

    if (action === "logoutAdmin") {
       if (data.token) {
           var sessOut = validateToken(data.token);
           if (sessOut) logAdminAction(sessOut.email, sessOut.role, "LOGOUT", "User logged out");
           try { CacheService.getScriptCache().remove("SESSION_" + data.token); } catch(e) {}
           try { PropertiesService.getScriptProperties().deleteProperty("SESSION_" + data.token); } catch(e) {}
       }
       return sendResponse({ status: "success" });
    }


    if (action === "processRecharge") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var pkg = data.package;
      var cardNumber = data.cardNumber;
      var nowObj = new Date();
      var timestamp = nowObj.toISOString();
      var reqBillDate = String(data.billDate || "").trim();
      var todayIST = Utilities.formatDate(nowObj, "Asia/Kolkata", "yyyy-MM-dd");
      var wtTimestamp = (/^\d{4}-\d{2}-\d{2}$/.test(reqBillDate) && reqBillDate !== todayIST)
        ? (reqBillDate + "T" + Utilities.formatDate(nowObj, "Asia/Kolkata", "HH:mm:ss") + "+05:30")
        : timestamp;
      
      var walletsSheet = getOrCreateSheet("Wallets");
      var wRows = walletsSheet.getDataRange().getValues();
      var walletId = null;
      var customerId = null;
      var currentBalance = 0;
      var rowIndex = -1;
      
      for (var i=1; i<wRows.length; i++) {
        if (wRows[i][1] === cardNumber) {
          walletId = wRows[i][0];
          customerId = wRows[i][2];
          currentBalance = parseFloat(wRows[i][3]) || 0;
          rowIndex = i + 1;
          break;
        }
      }
      
      if (!customerId && (data.customerName || data.phone)) {
        customerId = findOrCreateCustomer(data.customerName, data.phone, data.email, data.city);
      }
      
      if (!walletId) {
        walletId = "WAL-" + new Date().getTime();
        currentBalance = pkg.TotalPoints;
        walletsSheet.appendRow([walletId, cardNumber, customerId, currentBalance, "ACTIVE", timestamp, timestamp]);
      } else {
        if (customerId && rowIndex > 0) {
          walletsSheet.getRange(rowIndex, 3).setValue(customerId);
        }
        currentBalance += pkg.TotalPoints;
        walletsSheet.getRange(rowIndex, 4).setValue(currentBalance);
        walletsSheet.getRange(rowIndex, 7).setValue(timestamp);
      }
      
      var transId = "TXN-" + new Date().getTime();
      var transSheet = getOrCreateSheet("WalletTransactions");
      transSheet.appendRow([transId, walletId, "RECHARGE", pkg.PackageID, pkg.TotalPoints, 0, currentBalance, session.email, wtTimestamp, "Payment: " + (data.paymentMethod || "CASH"), data.adultCount || 0, data.childCount || 0]);
      
      // CREATE UNIFIED ORDER IN BILLS AND BILLITEMS SHEETS
      var recDiscount = parseFloat(data.discount) || 0;
      var recTotal = Math.max(0, (parseFloat(pkg.PayAmount) || 0) - recDiscount);
      var billId = createUnifiedOrder({
         clientTxnId: data.clientTxnId || "",
         billDate: reqBillDate,
         orderPrefix: "GF",
         staffId: session.email,
         customerId: customerId,
         subtotal: pkg.PayAmount,
         total: recTotal,
         paymentMethod: data.paymentMethod || "CASH",
         paymentSplits: data.paymentSplits || [],
         coupon: data.couponCode || "",
         discount: recDiscount,
         items: [{
             id: pkg.PackageID || "PKG-RECHARGE",
             name: "Ground Floor Recharge (" + pkg.TotalPoints + " Pts)",
             zone: "Ground",
             visitorType: "Mixed",
             qty: 1,
             price: pkg.PayAmount,
             total: recTotal
         }],
         adultCount: data.adultCount || 0,
         childCount: data.childCount || 0
      });
      
      logAdminAction(session.email, session.role, "RECHARGE_CARD", "Card: " + cardNumber + " Amount: " + pkg.PayAmount + " Bill: " + billId);
      
      return sendResponse({ 
          status: "success", 
          billId: billId,
          transaction: billId, 
          balance: currentBalance,
          cardNumber: cardNumber
      });
    }

    if (action === "processMultiGameUsage") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var cardNumber = data.cardNumber;
      var customerId = data.customerId;
      var items = data.items || [];
      
      if (items.length === 0) return sendResponse({ status: "error", message: "No items selected." });
      
      var timestamp = new Date().toISOString();
      var dateStr = new Date().toLocaleDateString('en-US');
      var timeStr = new Date().toLocaleTimeString('en-US');
      
      // Fetch fresh pricing
      var gfSheet = getOrCreateSheet("GroundFloorPricing");
      var gfRows = gfSheet.getDataRange().getValues();
      var validPrices = {};
      for (var i=1; i<gfRows.length; i++) {
        if (gfRows[i][3] === "ACTIVE") {
          validPrices[gfRows[i][0]] = { name: gfRows[i][1], price: parseFloat(gfRows[i][2]) };
        }
      }
      
      var totalCost = 0;
      var validatedItems = [];
      
      for (var i=0; i<items.length; i++) {
         var item = items[i];
         var attrId = item.attractionId;
         var qty = parseInt(item.quantity);
         if (qty <= 0) continue;
         
         var serverPriceInfo = validPrices[attrId];
         var unitPrice = (item.price !== undefined && item.price !== null && !isNaN(parseFloat(item.price))) ? parseFloat(item.price) : (serverPriceInfo ? serverPriceInfo.price : 0);
         var attrName = (serverPriceInfo && serverPriceInfo.name) ? serverPriceInfo.name : (item.name || attrId);
         
         if (unitPrice < 0 || isNaN(unitPrice)) {
            return sendResponse({ status: "error", message: "Invalid price for " + attrName });
         }
         
         var itemCost = unitPrice * qty;
         totalCost += itemCost;
         validatedItems.push({
            id: attrId,
            name: attrName,
            qty: qty,
            price: unitPrice,
            total: itemCost
         });
      }
      
      if (totalCost <= 0) return sendResponse({ status: "error", message: "Invalid total cost." });
      
      // Verify Wallet
      var walletsSheet = getOrCreateSheet("Wallets");
      var wRows = walletsSheet.getDataRange().getValues();
      var walletId = null;
      var currentBalance = 0;
      var rowIndex = -1;
      
      for (var i=1; i<wRows.length; i++) {
        if (wRows[i][1] === cardNumber) {
          walletId = wRows[i][0];
          currentBalance = parseFloat(wRows[i][3]) || 0;
          if (wRows[i][4] !== "ACTIVE") return sendResponse({ status: "error", message: "Wallet inactive." });
          rowIndex = i + 1;
          break;
        }
      }
      
      if (!walletId) return sendResponse({ status: "error", message: "Wallet not found." });
      
      if (currentBalance < totalCost) {
         return sendResponse({ 
             status: "error", 
             code: "INSUFFICIENT_FUNDS",
             message: "Insufficient Points", 
             required: totalCost, 
             available: currentBalance 
         });
      }
      
      // Deduct Points
      currentBalance -= totalCost;
      walletsSheet.getRange(rowIndex, 4).setValue(currentBalance);
      walletsSheet.getRange(rowIndex, 7).setValue(timestamp);
      
      var nowUsage = new Date();
      var usageIso = nowUsage.toISOString();
      var reqUsageDate = String(data.billDate || "").trim();
      var usageTodayIST = Utilities.formatDate(nowUsage, "Asia/Kolkata", "yyyy-MM-dd");
      var usageWtTs = (/^\d{4}-\d{2}-\d{2}$/.test(reqUsageDate) && reqUsageDate !== usageTodayIST)
        ? (reqUsageDate + "T" + Utilities.formatDate(nowUsage, "Asia/Kolkata", "HH:mm:ss") + "+05:30")
        : usageIso;
      var transId = "TXN-" + nowUsage.getTime();
      var transSheet = getOrCreateSheet("WalletTransactions");
      transSheet.appendRow([transId, walletId, "MULTI_GAME_USAGE", "BILL-LINK", 0, totalCost, currentBalance, session.email, usageWtTs, validatedItems.length + " games played", data.adultCount || 0, data.childCount || 0]);
      
      // Map validated items for unified order
      for(var i=0; i<validatedItems.length; i++) validatedItems[i].zone = "Ground";
      
      var billId = createUnifiedOrder({
         billDate: reqUsageDate,
         orderPrefix: "GF",
         staffId: session.email,
         customerId: customerId,
         subtotal: totalCost,
         total: totalCost,
         paymentMethod: "WALLET_POINTS",
         items: validatedItems,
         adultCount: data.adultCount || 0,
         childCount: data.childCount || 0
      });
      
      logAdminAction(session.email, session.role, "MULTI_GAME_USAGE", "Bill " + billId + " for " + totalCost + " pts");
      
      return sendResponse({ 
          status: "success", 
          billId: billId,
          transaction: transId,
          balance: currentBalance,
          cost: totalCost
      });
    }


    if (action === "processFirstFloorBilling") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var childQty = parseInt(data.childQty) || 0;
      var adultQty = parseInt(data.adultQty) || 0;
      var paymentMethod = data.paymentMethod || "Cash";
      var customerName = data.customerName || "Walk-in Customer";
      var phone = data.phone || "";
      
      if (childQty <= 0 && adultQty <= 0) {
        return sendResponse({ status: "error", message: "No tickets selected." });
      }
      
      var timestamp = new Date().toISOString();
      var dateStr = new Date().toLocaleDateString('en-US');
      var timeStr = new Date().toLocaleTimeString('en-US');
      
      // Fetch Pricing
      var ffSheet = getOrCreateSheet("FirstFloorPricing");
      var ffRows = ffSheet.getDataRange().getValues();
      var pkgId = "FF-PKG-01", pkgName = "First Floor Access", cPrice = 599, aPrice = 899;
      
      for (var i=1; i<ffRows.length; i++) {
        if (ffRows[i][5] === "ACTIVE") {
          pkgId = ffRows[i][0] || pkgId;
          pkgName = ffRows[i][1] || pkgName;
          cPrice = parseFloat(ffRows[i][2]) || cPrice;
          aPrice = parseFloat(ffRows[i][3]) || aPrice;
          break;
        }
      }
      
      if (data.childPrice !== undefined && data.childPrice !== null && !isNaN(parseFloat(data.childPrice))) {
        cPrice = parseFloat(data.childPrice);
      }
      if (data.adultPrice !== undefined && data.adultPrice !== null && !isNaN(parseFloat(data.adultPrice))) {
        aPrice = parseFloat(data.adultPrice);
      }
      var childTotal = childQty * cPrice;
      var adultTotal = adultQty * aPrice;
      var subtotal = childTotal + adultTotal;
      var discount = parseFloat(data.discount) || 0;
      var grandTotal = Math.max(0, subtotal - discount);
      
      var customerId = findOrCreateCustomer(customerName, phone, "", "");
      var durationStr = String(data.duration || "").trim();
      var itemTitle = durationStr ? (pkgName + " [" + durationStr + "]") : pkgName;
      var items = [];
      if (childQty > 0) items.push({ id: pkgId, name: itemTitle, zone: "First Floor", visitorType: "Child", qty: childQty, price: cPrice, total: childTotal });
      if (adultQty > 0) items.push({ id: pkgId, name: itemTitle, zone: "First Floor", visitorType: "Adult", qty: adultQty, price: aPrice, total: adultTotal });
      
      var billId = createUnifiedOrder({
         clientTxnId: data.clientTxnId || "",
         billDate: data.billDate || "",
         orderPrefix: "FF",
         staffId: session.email,
         customerId: customerId,
         subtotal: subtotal,
         total: grandTotal,
         paymentMethod: paymentMethod,
         paymentSplits: data.paymentSplits || [],
         coupon: data.couponCode || "",
         discount: discount,
         adultCount: adultQty,
         childCount: childQty,
         items: items
      });
      
      logAdminAction(session.email, session.role, "FF_BILLING", "Bill " + billId + " for " + grandTotal + " INR");
      
      return sendResponse({ 
          status: "success", 
          billId: billId,
          total: grandTotal,
          childTotal: childTotal,
          adultTotal: adultTotal,
          duration: durationStr
      });
    }


    if (action === "processOutdoorBilling") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var items = data.items || [];
      var paymentMethod = data.paymentMethod || "Cash";
      var customerName = data.customerName || "Walk-in Customer";
      var phone = data.phone || "";
      
      if (items.length === 0) return sendResponse({ status: "error", message: "No items selected." });
      
      var timestamp = new Date().toISOString();
      var dateStr = new Date().toLocaleDateString('en-US');
      var timeStr = new Date().toLocaleTimeString('en-US');
      
      // Fetch fresh pricing
      var outdoorSheet = getOrCreateSheet("OutdoorPricing");
      var oRows = outdoorSheet.getDataRange().getValues();
      var validPrices = {};
      for (var i=1; i<oRows.length; i++) {
        if (oRows[i][3] === "ACTIVE") {
          validPrices[oRows[i][0]] = { name: oRows[i][1], price: parseFloat(oRows[i][2]) };
        }
      }
      
      var totalCost = 0;
      var validatedItems = [];
      
      for (var i=0; i<items.length; i++) {
         var item = items[i];
         var attrId = item.id;
         var qty = parseInt(item.qty);
         if (qty <= 0) continue;
         
         var serverPriceInfo = validPrices[attrId];
         var unitPrice = (item.price !== undefined && item.price !== null && !isNaN(parseFloat(item.price))) ? parseFloat(item.price) : (serverPriceInfo ? serverPriceInfo.price : 0);
         var attrName = (serverPriceInfo && serverPriceInfo.name) ? serverPriceInfo.name : (item.name || attrId);
         
         if (unitPrice < 0 || isNaN(unitPrice)) {
            return sendResponse({ status: "error", message: "Invalid price for " + attrName });
         }
         
         var itemCost = unitPrice * qty;
         totalCost += itemCost;
         validatedItems.push({
            id: attrId,
            name: attrName,
            qty: qty,
            price: unitPrice,
            total: itemCost
         });
      }
      
      if (totalCost <= 0) return sendResponse({ status: "error", message: "Invalid total cost." });
      
      var customerId = findOrCreateCustomer(customerName, phone, "", "");
      for(var i=0; i<validatedItems.length; i++) validatedItems[i].zone = "Outdoor";
      
      var discountAmt = parseFloat(data.discount) || 0;
      var grandTotal = Math.max(0, totalCost - discountAmt);
      
      var billId = createUnifiedOrder({
         clientTxnId: data.clientTxnId || "",
         billDate: data.billDate || "",
         orderPrefix: "OUT",
         staffId: session.email,
         customerId: customerId,
         subtotal: totalCost,
         total: grandTotal,
         paymentMethod: paymentMethod,
         paymentSplits: data.paymentSplits || [],
         coupon: data.couponCode || "",
         discount: discountAmt,
         adultCount: data.adultCount || 0,
         childCount: data.childCount || 0,
         items: validatedItems
      });
      
      logAdminAction(session.email, session.role, "OUTDOOR_BILLING", "Bill " + billId + " for " + grandTotal + " INR");
      
      return sendResponse({ 
          status: "success", 
          billId: billId,
          total: grandTotal,
          items: validatedItems
      });
    }


    if (action === "processAddonsBilling") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var items = data.items || [];
      var paymentMethod = data.paymentMethod || "Cash";
      var customerName = data.customerName || "Walk-in Customer";
      var phone = data.phone || "";
      
      if (items.length === 0) return sendResponse({ status: "error", message: "No items selected." });
      
      var timestamp = new Date().toISOString();
      var dateStr = new Date().toLocaleDateString('en-US');
      var timeStr = new Date().toLocaleTimeString('en-US');
      
      // Fetch fresh pricing
      var prodSheet = getOrCreateSheet("Products");
      var pRows = prodSheet.getDataRange().getValues();
      var validPrices = {};
      for (var i=1; i<pRows.length; i++) {
        if (pRows[i][5] === "ACTIVE") {
          validPrices[pRows[i][0]] = { name: pRows[i][1], price: parseFloat(pRows[i][3]), taxRate: parseFloat(pRows[i][4]) || 0 };
        }
      }
      
      var subtotal = 0;
      var taxTotal = 0;
      var validatedItems = [];
      
      for (var i=0; i<items.length; i++) {
         var item = items[i];
         var prodId = item.id;
         var qty = parseInt(item.qty);
         if (qty <= 0) continue;
         
         var serverProd = validPrices[prodId];
         var hasCustomPrice = (item.price !== undefined && item.price !== null && !isNaN(parseFloat(item.price)));
         var unitPrice = hasCustomPrice ? parseFloat(item.price) : (serverProd ? (serverProd.price + (serverProd.price * serverProd.taxRate / 100)) : 0);
         var itemName = (serverProd && serverProd.name) ? serverProd.name : (item.name || prodId);
         
         if (unitPrice < 0 || isNaN(unitPrice)) {
            return sendResponse({ status: "error", message: "Invalid price for " + itemName });
         }
         
         var itemCost = unitPrice * qty;
         subtotal += itemCost;
         
         validatedItems.push({
            id: prodId,
            name: itemName,
            qty: qty,
            price: unitPrice,
            total: itemCost,
            zone: "Add-ons"
         });
      }
      
      var discountAmt = parseFloat(data.discount) || 0;
      var grandTotal = Math.max(0, subtotal - discountAmt);
      if (subtotal <= 0 && grandTotal <= 0) return sendResponse({ status: "error", message: "Invalid total cost." });
      
      var customerId = findOrCreateCustomer(customerName, phone, "", "");
      
      var billId = createUnifiedOrder({
         clientTxnId: data.clientTxnId || "",
         billDate: data.billDate || "",
         orderPrefix: "ADD",
         staffId: session.email,
         customerId: customerId,
         subtotal: subtotal,
         total: grandTotal,
         paymentMethod: paymentMethod,
         paymentSplits: data.paymentSplits || [],
         coupon: data.couponCode || "",
         discount: discountAmt,
         items: validatedItems
      });

      // Auto-deduct Grip Socks inventory if any socks were billed
      var socksSoldQty = 0;
      for (var k = 0; k < validatedItems.length; k++) {
         var vItem = validatedItems[k];
         if (String(vItem.id) === "PROD-01" || String(vItem.name || "").toLowerCase().indexOf("socks") !== -1) {
            socksSoldQty += (parseInt(vItem.qty, 10) || 0);
         }
      }
      var updatedSocksStock = null;
      if (socksSoldQty > 0) {
         var invRes = adjustSocksStock(-socksSoldQty, "POS_SALE", session.email, billId, null, false);
         if (invRes) updatedSocksStock = invRes.stock;
      }
      
      logAdminAction(session.email, session.role, "ADDONS_BILLING", "Bill " + billId + " for " + grandTotal + " INR");
      
      return sendResponse({ 
          status: "success", 
          billId: billId,
          total: grandTotal,
          items: validatedItems,
          socksStock: updatedSocksStock
      });
    }


    if (action === "validateQR") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var rawQr = String(data.qr || "").trim().toUpperCase();
      if (!rawQr) return sendResponse({ status: "error", message: "No QR data provided" });

      // Extract recognized bill/wallet ID if QR contains URL or extra prefix text
      var qr = rawQr;
      var idMatch = rawQr.match(/(?:B-FF|B-OUT|B-ADD|B-GF-REC|B-GF-USE|B-GF|FF|OUT|ADD|GF|USE|BK|WAL|KF)-[A-Z0-9-]+/);
      if (idMatch) qr = idMatch[0];
      
      // Check if it's a Wallet Card (WAL-, KF-XXXXXX, or 9-10 char card code)
      if (qr.indexOf("WAL-") === 0 || qr.indexOf("KF-") === 0 || qr.length === 9 || qr.length === 10) {
         var wSheet = getOrCreateSheet("Wallets");
         var wRows = wSheet.getDataRange().getValues();
         for (var i = 1; i < wRows.length; i++) {
            var wIdCell = String(wRows[i][0] || "").trim().toUpperCase();
            var wCardCell = String(wRows[i][1] || "").trim().toUpperCase();
            if (wIdCell === qr || wCardCell === qr) {
                return sendResponse({
                   status: "success",
                   type: "WALLET",
                   data: {
                      id: wRows[i][0],
                      cardNumber: wRows[i][1],
                      balance: wRows[i][3],
                      walletStatus: wRows[i][4]
                   }
                });
            }
         }
         if (qr.indexOf("WAL-") === 0 || qr.indexOf("KF-") === 0) {
             return sendResponse({ status: "error", message: "Wallet card " + qr + " not found." });
         }
      }
      
      // Else it's an Order/Booking (FF-, OUT-, ADD-, B-FF-, B-OUT-, B-ADD-, BK-)
      var bSheet = getOrCreateSheet("Bills");
      var bRows = bSheet.getDataRange().getValues();
      var orderFound = null;
      var cId = "";
      var matchedOrderId = qr;
      
      for (var i = 1; i < bRows.length; i++) {
         var rowBillId = String(bRows[i][0] || "").trim().toUpperCase();
         if (rowBillId === qr) {
            matchedOrderId = String(bRows[i][0]).trim();
            orderFound = {
               orderId: matchedOrderId,
               date: bRows[i][2],
               time: bRows[i][3],
               status: bRows[i][13],
               total: bRows[i][10],
               adultCount: parseInt(bRows[i][14]) || 0,
               childCount: parseInt(bRows[i][15]) || 0
            };
            cId = bRows[i][5];
            break;
         }
      }
      
      if (!orderFound) return sendResponse({ status: "error", message: "Invalid QR Code or Booking not found (" + qr + ")" });
      
      // Get Items
      var items = [];
      var biSheet = getOrCreateSheet("BillItems");
      var biRows = biSheet.getDataRange().getValues();
      for (var i = 1; i < biRows.length; i++) {
         if (String(biRows[i][1] || "").trim().toUpperCase() === qr) {
            items.push({
               name: biRows[i][3],
               visitorType: biRows[i][6],
               qty: biRows[i][7],
               zone: biRows[i][4]
            });
         }
      }
      
      // Get Customer Name
      var customerName = "Guest";
      if (cId) {
         var cSheet = getOrCreateSheet("Customers");
         var cRows = cSheet.getDataRange().getValues();
         for (var i=1; i<cRows.length; i++) {
             if (cRows[i][0] === cId) { customerName = cRows[i][1]; break; }
         }
      }
      
      orderFound.items = items;
      orderFound.customer = customerName;
      
      return sendResponse({
         status: "success",
         type: "BOOKING",
         data: orderFound
      });
    }
    
    if (action === "processCheckIn") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var orderId = data.orderId;
      var bSheet = getOrCreateSheet("Bills");
      var bRows = bSheet.getDataRange().getValues();
      var rowIndex = -1;
      
      for (var i = 1; i < bRows.length; i++) {
         if (bRows[i][0] === orderId) {
            rowIndex = i + 1;
            break;
         }
      }
      
      if (rowIndex === -1) return sendResponse({ status: "error", message: "Order not found" });
      
      bSheet.getRange(rowIndex, 14).setValue("CHECKED_IN");
      
      var checkInSheet = getOrCreateSheet("CheckIns");
      var cid = "CHK-" + new Date().getTime();
      checkInSheet.appendRow([cid, orderId, new Date().toLocaleDateString('en-US'), new Date().toLocaleTimeString('en-US'), session.email]);
      
      logAdminAction(session.email, session.role, "CHECK_IN", "Checked in Order " + orderId);
      
      return sendResponse({ status: "success", checkInId: cid });
    }


    if (action === "processRefund") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var txnId = data.transactionId;
      var reason = data.reason;
      var authEmail = data.authEmail;
      var authPass = data.authPass;
      
      if (!txnId || !reason || !authEmail || !authPass) {
         return sendResponse({ status: "error", message: "Missing required fields" });
      }
      
      // Validate Admin/Manager Credentials (check AdminUsers first, then legacy Staff sheet)
      var isAuthorized = false;
      var auSheet = getOrCreateSheet("AdminUsers", ["Email", "PasswordHash", "Role", "Status", "ResetOTP", "OTPExpiry"]);
      var auRows = auSheet.getDataRange().getValues();
      var authEmailLower = String(authEmail || "").toLowerCase().trim();
      var authHash = generateHash(String(authPass || ""));
      var authClean = String(authPass || "").trim();
      for (var i = 1; i < auRows.length; i++) {
         var rMail = String(auRows[i][0] || "").toLowerCase().trim();
         var rPass = String(auRows[i][1] || "").trim();
         var rRole = String(auRows[i][2] || "").toUpperCase().trim();
         var rStatus = String(auRows[i][3] || "ACTIVE").toUpperCase().trim();
         if (rMail === authEmailLower && rStatus === "ACTIVE" && (rRole === "SUPER_ADMIN" || rRole === "ADMIN" || rRole === "MANAGER")) {
             if (rPass === authHash || rPass === authPass || rPass === authClean) {
                 isAuthorized = true;
                 break;
             }
         }
      }
      if (!isAuthorized) {
          var staffSheet = getOrCreateSheet("Staff");
          var staffRows = staffSheet.getDataRange().getValues();
          for (var i = 1; i < staffRows.length; i++) {
             if (String(staffRows[i][2] || "").toLowerCase().trim() === authEmailLower && staffRows[i][3] === authPass) {
                 var role = String(staffRows[i][4] || "").toUpperCase();
                 if (role === "SUPER_ADMIN" || role === "ADMIN" || role === "MANAGER") {
                     isAuthorized = true;
                     break;
                 }
             }
          }
      }
      if (!isAuthorized) return sendResponse({ status: "error", message: "Invalid Manager/Admin credentials." });
      
      var refundSheet = getOrCreateSheet("Refunds");
      var d = new Date();
      var rDate = d.toLocaleDateString('en-US');
      var rTime = d.toLocaleTimeString('en-US');
      var refundId = "REF-" + d.getTime();
      
      if (txnId.indexOf("TXN-") === 0) {
          // WalletTransaction
          var wtSheet = getOrCreateSheet("WalletTransactions");
          var wtRows = wtSheet.getDataRange().getValues();
          var foundIndex = -1;
          for (var i = 1; i < wtRows.length; i++) {
             if (wtRows[i][0] === txnId) {
                 foundIndex = i;
                 break;
             }
          }
          if (foundIndex === -1) return sendResponse({ status: "error", message: "Transaction not found." });
          
          var walletId = wtRows[foundIndex][1];
          var pointsUsed = parseFloat(wtRows[foundIndex][5]);
          
          // Re-credit the wallet
          var wSheet = getOrCreateSheet("Wallets");
          var wRows = wSheet.getDataRange().getValues();
          for (var i = 1; i < wRows.length; i++) {
             if (wRows[i][0] === walletId) {
                 var currentBalance = parseFloat(wRows[i][3]) || 0;
                 wSheet.getRange(i + 1, 4).setValue(currentBalance + pointsUsed);
                 break;
             }
          }
          
          // Mark Original as Refunded
          // (Wait, WalletTransactions doesn't have a status column. Let's add it dynamically or just log the refund)
          // We can't safely edit the row if we don't have a status column, but we CAN add a POINT_REVERSAL row.
          
          var revId = "REV-" + d.getTime();
          wtSheet.appendRow([revId, walletId, "POINT_REVERSAL", "", "", -pointsUsed, currentBalance + pointsUsed, authEmail, d.toISOString()]);
          
          refundSheet.appendRow([refundId, rDate, rTime, txnId, 0, pointsUsed, reason, authEmail, session.email]);
          
          return sendResponse({ status: "success", message: "Point reversal processed." });
          
      } else {
          // Bills (First Floor, Outdoor, Addons, Recharges)
          var bSheet = getOrCreateSheet("Bills");
          var bRows = bSheet.getDataRange().getValues();
          var foundIndex = -1;
          for (var i = 1; i < bRows.length; i++) {
             if (bRows[i][0] === txnId) {
                 foundIndex = i + 1;
                 break;
             }
          }
          if (foundIndex === -1) return sendResponse({ status: "error", message: "Transaction not found." });
          
          if (bRows[foundIndex - 1][13] === "REFUNDED") {
              return sendResponse({ status: "error", message: "Already refunded." });
          }
          
          var amt = bRows[foundIndex - 1][10];
          
          // Mark as Refunded
          bSheet.getRange(foundIndex, 14).setValue("REFUNDED");
          
          // If it was a recharge, ideally we should debit the wallet, but typically cash refunds on wallets are messy. 
          // For now, we just mark the bill as refunded and log it.
          
          refundSheet.appendRow([refundId, rDate, rTime, txnId, amt, 0, reason, authEmail, session.email]);
          
          return sendResponse({ status: "success", message: "Refund processed." });
      }
    }


    if (action === "getShiftStatus") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var sSheet = getOrCreateSheet("Shifts");
      var sRows = sSheet.getDataRange().getValues();
      var activeShift = null;
      var activeRowIndex = -1;
      
      for (var i = sRows.length - 1; i > 0; i--) {
          if (sRows[i][1] === session.email && sRows[i][10] === "OPEN") {
              activeShift = {
                  id: sRows[i][0],
                  staff: sRows[i][1],
                  startTime: sRows[i][2],
                  openingCash: parseFloat(sRows[i][4]) || 0
              };
              activeRowIndex = i + 1;
              break;
          }
      }
      
      if (!activeShift) {
          return sendResponse({ status: "success", shift: null });
      }
      
      // Calculate live totals
      var bSheet = getOrCreateSheet("Bills");
      var bRows = bSheet.getDataRange().getValues();
      
      var totals = {
          cash: 0,
          upi: 0,
          card: 0,
          recharges: 0,
          directSales: 0,
          refunds: 0,
          coupons: 0
      };
      
      var shiftStartMs = new Date(activeShift.startTime).getTime();
      
      for (var i = 1; i < bRows.length; i++) {
          var bStaff = bRows[i][4];
          if (bStaff !== session.email) continue;
          
          var bDateStr = bRows[i][2] + " " + bRows[i][3]; // Date + Time
          var bTimeMs = new Date(bDateStr).getTime();
          if (bTimeMs < shiftStartMs) continue;
          
          var amt = parseFloat(bRows[i][10]) || 0;
          var pMethod = bRows[i][12];
          var status = bRows[i][13];
          var type = String(bRows[i][0]).split('-')[0]; // B, TXN, BK
          
          if (status === "COMPLETED") {
              if (pMethod === "Cash") totals.cash += amt;
              else if (pMethod === "UPI") totals.upi += amt;
              else if (pMethod === "Card") totals.card += amt;
              
              if (type === "TXN") totals.recharges += amt;
              else if (type === "B") totals.directSales += amt;
              
              var discount = parseFloat(bRows[i][8]) || 0;
              totals.coupons += discount;
          } else if (status === "REFUNDED") {
              totals.refunds += amt;
          }
      }
      
      totals.expectedCash = activeShift.openingCash + totals.cash - totals.refunds; // Assuming all refunds are cash for simplicity unless specified
      
      activeShift.liveTotals = totals;
      
      return sendResponse({ status: "success", shift: activeShift });
    }
    
    if (action === "openShift") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var sSheet = getOrCreateSheet("Shifts");
      var sRows = sSheet.getDataRange().getValues();
      
      for (var i = 1; i < sRows.length; i++) {
          if (sRows[i][1] === session.email && sRows[i][10] === "OPEN") {
              return sendResponse({ status: "error", message: "You already have an open shift." });
          }
      }
      
      var shiftId = "SHF-" + new Date().getTime();
      var startTime = new Date().toISOString();
      var openingCash = parseFloat(data.openingCash) || 0;
      
      sSheet.appendRow([shiftId, session.email, startTime, "", openingCash, "", "", "", "", "", "OPEN"]);
      
      logAdminAction(session.email, session.role, "OPEN_SHIFT", "Opened shift " + shiftId);
      
      return sendResponse({ status: "success", shiftId: shiftId });
    }
    
    if (action === "closeShift") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      
      var actualCash = parseFloat(data.actualCash) || 0;
      
      var sSheet = getOrCreateSheet("Shifts");
      var sRows = sSheet.getDataRange().getValues();
      var activeRowIndex = -1;
      var activeShiftId = "";
      var openingCash = 0;
      var startTimeMs = 0;
      
      for (var i = sRows.length - 1; i > 0; i--) {
          if (sRows[i][1] === session.email && sRows[i][10] === "OPEN") {
              activeRowIndex = i + 1;
              activeShiftId = sRows[i][0];
              openingCash = parseFloat(sRows[i][4]) || 0;
              startTimeMs = new Date(sRows[i][2]).getTime();
              break;
          }
      }
      
      if (activeRowIndex === -1) return sendResponse({ status: "error", message: "No active shift found." });
      
      // Recalculate finals
      var bSheet = getOrCreateSheet("Bills");
      var bRows = bSheet.getDataRange().getValues();
      var cashCollected = 0;
      var refunds = 0;
      var upi = 0;
      var card = 0;
      
      for (var i = 1; i < bRows.length; i++) {
          if (bRows[i][4] !== session.email) continue;
          var bTimeMs = new Date(bRows[i][2] + " " + bRows[i][3]).getTime();
          if (bTimeMs < startTimeMs) continue;
          
          var amt = parseFloat(bRows[i][10]) || 0;
          var pMethod = bRows[i][12];
          var status = bRows[i][13];
          
          if (status === "COMPLETED") {
              if (pMethod === "Cash") cashCollected += amt;
              else if (pMethod === "UPI") upi += amt;
              else if (pMethod === "Card") card += amt;
          } else if (status === "REFUNDED") {
              refunds += amt;
          }
      }
      
      var expectedCash = openingCash + cashCollected - refunds;
      var difference = actualCash - expectedCash;
      
      var endTime = new Date().toISOString();
      
      sSheet.getRange(activeRowIndex, 4).setValue(endTime);
      sSheet.getRange(activeRowIndex, 6).setValue(expectedCash);
      sSheet.getRange(activeRowIndex, 7).setValue(actualCash);
      sSheet.getRange(activeRowIndex, 8).setValue(difference);
      sSheet.getRange(activeRowIndex, 9).setValue(upi);
      sSheet.getRange(activeRowIndex, 10).setValue(card);
      sSheet.getRange(activeRowIndex, 11).setValue("CLOSED");
      
      logAdminAction(session.email, session.role, "CLOSE_SHIFT", "Closed shift " + activeShiftId + " Diff: " + difference);
      
      return sendResponse({ status: "success", difference: difference });
    }

    // AUTHENTICATION CHECK FOR PROTECTED POST ROUTES





    var publicActions = ["submitFeedback", "submitEnquiry", "submitInterest", "processOnlineBooking"];
    if (publicActions.indexOf(action) === -1) {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized. Token invalid or expired." });
      if (!checkPermission(session.role, action)) {
         logAdminAction(session.email, session.role, "UNAUTHORIZED_ACTION", action);
         return sendResponse({ status: "error", message: "Forbidden. Insufficient permissions." });
      }
      logAdminAction(session.email, session.role, action, "Triggered POST action");
    }


    // --- AUTHENTICATION ENDPOINTS (Public) ---
    if (action === "fetchTransactionHistory") {
      var token = data.token || (e.parameter ? e.parameter.token : "");
      var session = validateToken(token) || { email: "counter@kurunjifunworld.com", role: "COUNTER_STAFF" };
      return handleFetchTransactionHistory(e, data, session);
    }

    // Duplicate legacy auth block removed; handled at top of doPost

    // --- PUBLIC DATA ENDPOINTS ---
    if (action === "submitFeedback") {
      var sheet = getOrCreateSheet("Feedbacks");
      var id = generateId("#F");
      var dateStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      
      var avgRating = 5;
      if (data.ratings && Object.keys(data.ratings).length > 0) {
        var sum = 0, count = 0;
        for (var k in data.ratings) { sum += parseInt(data.ratings[k]); count++; }
        if (count > 0) avgRating = Math.round(sum / count);
      } else if (data.rating) {
        avgRating = data.rating;
      }
      var comments = (data.suggestions && data.comments) ? "Suggestions: " + data.suggestions + "\n\nReview: " + data.comments : (data.suggestions || data.comments || "");
      
      sheet.appendRow([id, dateStr, data.name || data.guestName || "", data.phone || "", data.email || "", avgRating, comments, "PENDING", data.visitType || "", data.hoursSpent || "", data.ratings ? (data.ratings['Indoor Attractions'] || "") : "", data.ratings ? (data.ratings['Outdoor Attractions'] || "") : "", data.ratings ? (data.ratings['VR Experience'] || "") : "", data.ratings ? (data.ratings['Cleanliness'] || "") : "", data.ratings ? (data.ratings['Staff Behaviour'] || "") : "", data.ratings ? (data.ratings['Value for Money'] || "") : "", data.favorites ? data.favorites.join(', ') : ""]);
      return sendResponse({ status: "success" });
    }
    
    if (action === "submitEnquiry") {
      var sheet = getOrCreateSheet("Enquiries");
      var id = generateId("#E");
      var dateStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      sheet.appendRow([id, dateStr, data.name || "", data.phone || "", data.email || "", data.type || "", data.message || "", "NEW"]);
      return sendResponse({ status: "success" });
    }
    
    
    if (action === "processOnlineBooking") {
      // Create unified architecture entry point for future website integrations
      
      // 1. Identify/Create Customer
      var custId = findOrCreateCustomer(data.customerName, data.phone, data.email, data.city);
      
      var visitDate = data.visitDate;
      var timeSlot = data.timeSlot;
      var couponCode = data.couponCode || "";
      var subtotal = 0;
      var validatedItems = [];
      
      // 2. Process First Floor Items
      if (data.firstFloorItems && data.firstFloorItems.length > 0) {
          var ffSheet = getOrCreateSheet("FirstFloorPricing");
          var ffRows = ffSheet.getDataRange().getValues();
          for (var i = 0; i < data.firstFloorItems.length; i++) {
             var item = data.firstFloorItems[i]; // { name: "Adult Pass", qty: 2 }
             for (var j = 1; j < ffRows.length; j++) {
                 if (ffRows[j][0] === item.name) {
                     var price = parseFloat(ffRows[j][1]) || 0;
                     var lineTotal = price * item.qty;
                     subtotal += lineTotal;
                     validatedItems.push({
                         id: "FF-" + j,
                         name: item.name + " (" + visitDate + " " + timeSlot + ")",
                         zone: "First Floor",
                         floor: "1",
                         visitorType: item.name.indexOf("Adult") !== -1 ? "Adult" : "Child",
                         qty: item.qty,
                         unitPrice: price,
                         total: lineTotal
                     });
                     break;
                 }
             }
          }
      }
      
      // 3. Process Outdoor Items
      if (data.outdoorItems && data.outdoorItems.length > 0) {
          var oSheet = getOrCreateSheet("OutdoorPricing");
          var oRows = oSheet.getDataRange().getValues();
          for (var i = 0; i < data.outdoorItems.length; i++) {
             var item = data.outdoorItems[i]; 
             for (var j = 1; j < oRows.length; j++) {
                 if (oRows[j][0] === item.name) {
                     var price = parseFloat(oRows[j][1]) || 0;
                     var lineTotal = price * item.qty;
                     subtotal += lineTotal;
                     validatedItems.push({
                         id: "OUT-" + j,
                         name: item.name + " (" + visitDate + ")",
                         zone: "Outdoor",
                         floor: "0",
                         visitorType: "Any",
                         qty: item.qty,
                         unitPrice: price,
                         total: lineTotal
                     });
                     break;
                 }
             }
          }
      }
      
      // 4. Process Add-ons
      if (data.addons && data.addons.length > 0) {
          var aSheet = getOrCreateSheet("Addons");
          var aRows = aSheet.getDataRange().getValues();
          for (var i = 0; i < data.addons.length; i++) {
             var item = data.addons[i]; 
             for (var j = 1; j < aRows.length; j++) {
                 if (aRows[j][0] === item.name) {
                     var price = parseFloat(aRows[j][1]) || 0;
                     var lineTotal = price * item.qty;
                     subtotal += lineTotal;
                     validatedItems.push({
                         id: "ADD-" + j,
                         name: item.name,
                         zone: "Addons",
                         floor: "N/A",
                         visitorType: "N/A",
                         qty: item.qty,
                         unitPrice: price,
                         total: lineTotal
                     });
                     break;
                 }
             }
          }
      }
      
      // 5. Coupon Engine
      var discount = 0;
      if (couponCode) {
          // 'ALL' zone used as generic proxy for multi-zone online cart
          var cpnRes = processCouponEngine(couponCode, subtotal, "ALL", "ALL", custId, false);
          if (!cpnRes.valid) return sendResponse({ status: "error", message: "Coupon error: " + cpnRes.message });
          discount = cpnRes.discount;
      }
      
      var total = subtotal - discount;
      if (total < 0) total = 0;
      
      // Note: Payment Gateway integration would happen here
      var paymentMethod = data.paymentMethod || "ONLINE_GATEWAY";
      
      // 6. Unified Order Creation
      var orderId = createUnifiedOrder({
          orderPrefix: "BK-WEB",
          staffId: "SYSTEM",
          customerId: custId,
          subtotal: subtotal,
          discount: discount,
          coupon: couponCode,
          total: total,
          paymentMethod: paymentMethod,
          paymentStatus: "SUCCESS",
          bookingStatus: "BOOKED",
          items: validatedItems
      });
      
      // 7. QR Generation (Same mechanism as Phase 12 QR Tickets)
      var qrUrl = "https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=" + encodeURIComponent(orderId);
      
      return sendResponse({
          status: "success",
          bookingId: orderId,
          qrUrl: qrUrl,
          totalPaid: total,
          message: "Online Booking Architecture Connected"
      });
    }

      if (action === "submitInterest") {
      var sheet = getOrCreateSheet("UpcomingInterest");
      var id = generateId("#U");
      var dateStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      sheet.appendRow([id, dateStr, data.name || "", data.phone || "", data.email || "", data.attraction || "", "NEW"]);
      return sendResponse({ status: "success" });
    }

    // --- PROTECTED DATA ENDPOINTS ---
    var token = data.token || e.parameter.token;
    var session = validateToken(token);
    if (!session) return sendResponse({ status: "error", message: "UNAUTHORIZED" });
    
    if (!checkPermission(session.role, action)) {
      logAdminAction(session.email, session.role, "FORBIDDEN", "Attempted " + action);
      return sendResponse({ status: "error", message: "FORBIDDEN" });
    }

    if (action === "updateFeedbackStatus") {
      var sheet = getOrCreateSheet("Feedbacks");
      var rows = sheet.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        if (rows[i][0] === data.id) {
          sheet.getRange(i + 1, 8).setValue(data.status);
          logAdminAction(session.email, session.role, "UPDATE_FEEDBACK", data.id + " -> " + data.status);
          return sendResponse({ success: true });
        }
      }
      return sendResponse({ success: false, message: "ID not found" });
    }

    if (action === "updateEnquiryStatus") {
      var sheet = getOrCreateSheet("Enquiries");
      var rows = sheet.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        if (rows[i][0] === data.id) {
          sheet.getRange(i + 1, 8).setValue(data.status);
          logAdminAction(session.email, session.role, "UPDATE_ENQUIRY", data.id + " -> " + data.status);
          return sendResponse({ success: true });
        }
      }
      return sendResponse({ success: false, message: "ID not found" });
    }
    
    
    
    if (action === "fetchWalletHistory") {
      var query = String(data.query || "").trim().toLowerCase();
      if (!query) return sendResponse({ status: "error", message: "Empty search query." });
      
      var cSheet = getOrCreateSheet("Customers");
      var cRows = cSheet.getDataRange().getValues();
      var cMap = {}; // phone -> { id, name, phone }
      var idMap = {}; // id -> { id, name, phone }
      for (var i = 1; i < cRows.length; i++) {
         cMap[String(cRows[i][2])] = { id: cRows[i][0], name: cRows[i][1], phone: cRows[i][2] };
         idMap[cRows[i][0]] = { id: cRows[i][0], name: cRows[i][1], phone: cRows[i][2] };
      }
      
      var wSheet = getOrCreateSheet("Wallets");
      var wRows = wSheet.getDataRange().getValues();
      var targetWallet = null;
      var targetCustomer = null;
      
      for (var i = 1; i < wRows.length; i++) {
         var card = String(wRows[i][1]).toLowerCase();
         var cId = wRows[i][2];
         var cust = idMap[cId];
         
         if (card === query || (cust && String(cust.phone) === query) || (cust && String(cust.name).toLowerCase().indexOf(query) !== -1)) {
            targetWallet = {
                id: wRows[i][0],
                cardNumber: wRows[i][1],
                balance: parseFloat(wRows[i][3]) || 0,
                status: wRows[i][4]
            };
            targetCustomer = cust;
            break;
         }
      }
      
      if (!targetWallet) return sendResponse({ status: "error", message: "No wallet found matching query." });
      
      // Get Recharge Packages to map ID -> Money Paid
      var rpSheet = getOrCreateSheet("RechargePackages");
      var rpRows = rpSheet.getDataRange().getValues();
      var rpMap = {};
      for (var i = 1; i < rpRows.length; i++) {
         rpMap[rpRows[i][0]] = {
             payAmount: parseFloat(rpRows[i][2]) || 0,
             totalPoints: parseFloat(rpRows[i][3]) || 0
         };
      }
      
      // Look up Bills in case we need direct Money Paid from Bills. 
      // Bills -> CustomerID matching.
      var bSheet = getOrCreateSheet("Bills");
      var bRows = bSheet.getDataRange().getValues();
      var billMap = {};
      for (var i = 1; i < bRows.length; i++) {
         billMap[bRows[i][0]] = parseFloat(bRows[i][10]) || 0; // OrderID -> Amount
      }
      
      var wtSheet = getOrCreateSheet("WalletTransactions");
      var wtRows = wtSheet.getDataRange().getValues();
      
      var history = [];
      
      for (var i = wtRows.length - 1; i > 0; i--) {
          if (wtRows[i][1] === targetWallet.id) {
              var txnId = wtRows[i][0];
              var type = wtRows[i][2];
              var ref = wtRows[i][3];
              var ptsCr = parseFloat(wtRows[i][4]) || 0;
              var ptsDb = parseFloat(wtRows[i][5]) || 0;
              var balAfter = parseFloat(wtRows[i][6]) || 0;
              var timestamp = wtRows[i][8];
              
              var moneyPaid = 0;
              var desc = "";
              
              if (type === "RECHARGE") {
                  if (rpMap[ref]) {
                     moneyPaid = rpMap[ref].payAmount;
                  }
                  if (billMap[txnId]) { // If txnId matches bill ID
                     moneyPaid = billMap[txnId];
                  }
                  desc = "Recharge";
              } else if (type === "USAGE" || type === "MULTI_GAME_USAGE") {
                  desc = ref || "Game Usage";
              } else if (type === "POINT_REVERSAL") {
                  desc = "Reversal / Refund";
              } else {
                  desc = type;
              }
              
              history.push({
                 id: txnId,
                 type: type,
                 description: desc,
                 moneyPaid: moneyPaid,
                 pointsCredited: ptsCr,
                 pointsDebited: ptsDb,
                 balanceAfter: balAfter,
                 timestamp: timestamp
              });
          }
      }
      
      logAdminAction(session.email, session.role, "LOOKUP_WALLET", "Searched wallet: " + query);
      return sendResponse({ 
          status: "success", 
          wallet: targetWallet, 
          customer: targetCustomer, 
          history: history 
      });
    }

    if (action === "fetchAdminCoupons") {
      var cSheet = getOrCreateSheet("Coupons", ["couponId", "code", "description", "type", "value", "minimumOrder", "maximumDiscount", "validFrom", "validUntil", "maxUses", "perCustomerLimit", "applicableZone", "applicableProduct", "newCustomerOnly", "status"]);
      var cRows = cSheet.getDataRange().getValues();
      
      var crSheet = getOrCreateSheet("CouponRedemptions");
      var crRows = crSheet.getDataRange().getValues();
      
      var redemptions = {};
      var revenueMap = {}; // by code
      var discountMap = {};
      var bonusMap = {};
      
      // Calculate from redemptions
      for (var i = 1; i < crRows.length; i++) {
         var code = String(crRows[i][0]).toUpperCase();
         var orderId = String(crRows[i][1]);
         var disc = parseFloat(crRows[i][3]) || 0;
         var bonus = parseFloat(crRows[i][4]) || 0;
         
         if (!redemptions[code]) redemptions[code] = 0;
         if (!discountMap[code]) discountMap[code] = 0;
         if (!bonusMap[code]) bonusMap[code] = 0;
         
         redemptions[code]++;
         discountMap[code] += disc;
         bonusMap[code] += bonus;
         
         // Revenue mapping: we'd need to cross ref Bills for orderId, but for now we can fetch Bills quickly
      }
      
      var bSheet = getOrCreateSheet("Bills");
      var bRows = bSheet.getDataRange().getValues();
      var billRev = {};
      for (var i = 1; i < bRows.length; i++) {
          if (bRows[i][13] === "COMPLETED" || bRows[i][13] === "CHECKED_IN") {
             billRev[String(bRows[i][0])] = parseFloat(bRows[i][10]) || 0;
          }
      }
      
      var revMap = {};
      for (var i = 1; i < crRows.length; i++) {
         var code = String(crRows[i][0]).toUpperCase();
         var orderId = String(crRows[i][1]);
         if (!revMap[code]) revMap[code] = 0;
         if (billRev[orderId]) revMap[code] += billRev[orderId];
      }
      
      var coupons = [];
      for (var i = 1; i < cRows.length; i++) {
          var code = String(cRows[i][1]).toUpperCase();
          coupons.push({
             couponId: cRows[i][0],
             code: code,
             description: cRows[i][2],
             type: cRows[i][3],
             value: cRows[i][4],
             minimumOrder: cRows[i][5],
             maximumDiscount: cRows[i][6],
             validFrom: cRows[i][7],
             validUntil: cRows[i][8],
             maxUses: cRows[i][9],
             perCustomerLimit: cRows[i][10],
             applicableZone: cRows[i][11],
             applicableProduct: cRows[i][12],
             newCustomerOnly: cRows[i][13],
             status: cRows[i][14],
             usage: redemptions[code] || 0,
             revenueGenerated: revMap[code] || 0,
             discountGiven: discountMap[code] || 0,
             bonusGiven: bonusMap[code] || 0
          });
      }
      
      logAdminAction(session.email, session.role, "READ_COUPONS", "Fetched coupons");
      return sendResponse({ status: "success", coupons: coupons });
    }
    
    if (action === "saveAdminCoupon") {
      // Create or Edit
      var cSheet = getOrCreateSheet("Coupons");
      var cRows = cSheet.getDataRange().getValues();
      var isEdit = data.couponId ? true : false;
      var foundIndex = -1;
      
      var code = String(data.code).toUpperCase().trim();
      
      if (isEdit) {
         for (var i = 1; i < cRows.length; i++) {
            if (cRows[i][0] === data.couponId) {
               foundIndex = i + 1;
               break;
            }
         }
      } else {
         // Check if code exists
         for (var i = 1; i < cRows.length; i++) {
            if (String(cRows[i][1]).toUpperCase() === code) {
                return sendResponse({ status: "error", message: "Coupon code already exists." });
            }
         }
      }
      
      var couponId = data.couponId || "CPN-" + new Date().getTime();
      var rowData = [
          couponId,
          code,
          data.description || "",
          data.type || "PERCENTAGE",
          parseFloat(data.value) || 0,
          parseFloat(data.minimumOrder) || 0,
          parseFloat(data.maximumDiscount) || 0,
          data.validFrom || "",
          data.validUntil || "",
          parseInt(data.maxUses) || 0,
          parseInt(data.perCustomerLimit) || 1,
          data.applicableZone || "ALL",
          data.applicableProduct || "ALL",
          data.newCustomerOnly ? true : false,
          data.status || "ACTIVE"
      ];
      
      if (isEdit && foundIndex !== -1) {
          cSheet.getRange(foundIndex, 1, 1, rowData.length).setValues([rowData]);
          logAdminAction(session.email, session.role, "EDIT_COUPON", "Edited coupon " + code);
      } else {
          cSheet.appendRow(rowData);
          logAdminAction(session.email, session.role, "CREATE_COUPON", "Created coupon " + code);
      }
      
      return sendResponse({ status: "success", message: "Coupon saved." });
    }
    
    if (action === "updateAdminCouponStatus") {
      var cSheet = getOrCreateSheet("Coupons");
      var cRows = cSheet.getDataRange().getValues();
      for (var i = 1; i < cRows.length; i++) {
         if (cRows[i][0] === data.couponId) {
            cSheet.getRange(i + 1, 15).setValue(data.status); // Status is col 15
            logAdminAction(session.email, session.role, "UPDATE_COUPON_STATUS", "Set coupon " + data.couponId + " to " + data.status);
            return sendResponse({ status: "success" });
         }
      }
      return sendResponse({ status: "error", message: "Coupon not found." });
    }

      if (action === "updateCMS") {
      var sheet = getOrCreateSheet("CMS");
      var rows = sheet.getDataRange().getValues();
      var keysInSheet = {};
      for (var i = 1; i < rows.length; i++) {
        if (rows[i][0]) keysInSheet[rows[i][0]] = i + 1;
      }
      
      for (var key in data.payload) { // Assuming data.payload holds the CMS keys now to separate from token
        if (keysInSheet[key]) {
          sheet.getRange(keysInSheet[key], 2).setValue(data.payload[key]);
        } else {
          sheet.appendRow([key, data.payload[key]]);
        }
      }
      logAdminAction(session.email, session.role, "UPDATE_CMS", "Updated website text");
      return sendResponse({ success: true });
    }

    if (action === "deleteBill") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized. Please log in again." });

      var roleUpper = String(session.role || "").toUpperCase().trim();
      if (roleUpper !== "SUPER_ADMIN" && roleUpper !== "ADMIN") {
        logAdminAction(session.email, session.role, "DELETE_BILL_DENIED", "Non-admin attempted to delete bill: " + (data.transactionId || ""));
        return sendResponse({ status: "error", message: "Forbidden: Only Admin login can delete bills." });
      }

      var passcode = String(data.passcode || "").trim();
      if (passcode !== ADMIN_DELETE_PASSCODE) {
        logAdminAction(session.email, session.role, "DELETE_BILL_INVALID_PASSCODE", "Wrong passcode for bill: " + (data.transactionId || ""));
        return sendResponse({ status: "error", message: "Invalid security passcode." });
      }

      var txnId = String(data.transactionId || "").trim();
      if (!txnId) return sendResponse({ status: "error", message: "Missing Bill / Transaction ID." });

      var deleteMatching = function(sheetName, colIdx) {
        var removed = 0;
        try {
          var s = getOrCreateSheet(sheetName);
          var rows = s.getDataRange().getValues();
          for (var r = rows.length - 1; r >= 1; r--) {
            if (String(rows[r][colIdx] || "").trim() === txnId) {
              s.deleteRow(r + 1);
              removed++;
            }
          }
        } catch(e) {}
        return removed;
      };

      var deletedBills = deleteMatching("Bills", 0);
      var deletedItems = deleteMatching("BillItems", 1);
      var deletedPay = deleteMatching("Payments", 1);
      var deletedWt = deleteMatching("WalletTransactions", 0);

      if (deletedBills === 0 && deletedWt === 0) {
        return sendResponse({ status: "error", message: "Bill not found in records: " + txnId });
      }

      var reason = String(data.reason || "Admin Deleted").trim();
      logAdminAction(session.email, session.role, "DELETE_BILL", "Deleted " + txnId + " (Bills:" + deletedBills + ", Items:" + deletedItems + ", Payments:" + deletedPay + ", WT:" + deletedWt + ") Reason: " + reason);
      return sendResponse({ status: "success", message: "Bill " + txnId + " permanently deleted." });
    }

    if (action === "updateSocksInventory") {
      var session = validateToken(data.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized." });
      var mode = String(data.mode || "ADD").toUpperCase(); // ADD, SET, PRICE
      var qtyVal = parseInt(data.qty, 10);
      if (isNaN(qtyVal)) qtyVal = 0;
      var newPrice = (data.unitPrice !== undefined && data.unitPrice !== null && data.unitPrice !== "") ? parseFloat(data.unitPrice) : null;
      var newLowAlert = (data.lowStockAlert !== undefined && data.lowStockAlert !== null && data.lowStockAlert !== "") ? parseInt(data.lowStockAlert, 10) : null;
      var reason = String(data.reason || (mode === "SET" ? "MANUAL_COUNT" : "RESTOCK"));
      var resInv = adjustSocksStock(qtyVal, reason, session.email, "", newPrice, mode === "SET", newLowAlert);
      logAdminAction(session.email, session.role, "UPDATE_SOCKS_INV", mode + " qty=" + qtyVal + " price=" + newPrice + " stockAfter=" + resInv.stock);
      return sendResponse({ status: "success", inventory: resInv, logs: getSocksLogs(15) });
    }

    return sendResponse({ status: "error", message: "Unknown action" });
  } catch(err) {
    return sendResponse({ status: "error", message: err.toString() });
  }
}

// ------------------------------------------
// GET HANDLER (Reads)
// ------------------------------------------
function doGet(e) {
  try {
    if (!e || !e.parameter) return sendResponse({ status: "success", message: "Kurunji POS API Active" });
    var action = e.parameter.action;
  var publicActions = ["fetchPublicFeedbacks", "fetchCMS", "fetchAttractions", "fetchVRThemes", "fetchProducts"];
  if (publicActions.indexOf(action) === -1) {
      var session = validateToken(e.parameter.token);
      if (!session) return sendResponse({ status: "error", message: "Unauthorized. Token invalid or expired." });
      if (action === "validateAdminSession") {
         return sendResponse({ status: "success", email: session.email, role: session.role });
      }
      if (!checkPermission(session.role, action)) {
         return sendResponse({ status: "error", message: "Forbidden. Insufficient permissions." });
      }
  }

  
  // --- PUBLIC READS ---
  if (action === "fetchPublicFeedbacks") {
    var sheet = getOrCreateSheet("Feedbacks");
    var rows = sheet.getDataRange().getValues();
    var feedbacks = [];
    for (var i = rows.length - 1; i > 0; i--) { 
      if ((rows[i][1] || rows[i][2] || rows[i][6]) && String(rows[i][7]).trim().toUpperCase() === "APPROVED") {
        feedbacks.push({ date: rows[i][1] || "", guest: rows[i][2] || "Anonymous", rating: rows[i][5] || "", comments: rows[i][6] || "" });
      }
    }
    return sendResponse({ feedbacks: feedbacks });
  }
  
  if (action === "fetchCMS") {
    var sheet = getOrCreateSheet("CMS");
    var rows = sheet.getDataRange().getValues();
    var cmsData = {};
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0]) cmsData[rows[i][0]] = rows[i][1];
    }
    return sendResponse(cmsData);
  }
  

  if (action === "fetchProducts") {
    var sheet = getOrCreateSheet("Products");
    var rows = sheet.getDataRange().getValues();
    var products = [];
    var headers = rows[0] || [];
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0]) {
        var product = {};
        for (var j = 0; j < headers.length; j++) product[String(headers[j])] = rows[i][j];
        products.push(product);
      }
    }
    return sendResponse({ products: products });
  }
  if (action === "fetchAttractions") {
    var sheet = getOrCreateSheet("Attractions");
    var rows = sheet.getDataRange().getValues();
    var attractions = [];
    var headers = rows[0] || [];
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0]) {
        var attraction = {};
        for (var j = 0; j < headers.length; j++) attraction[String(headers[j]).toLowerCase()] = rows[i][j];
        attractions.push(attraction);
      }
    }
    return sendResponse({ attractions: attractions });
  }

  if (action === "fetchVRThemes") {
    var sheet = getOrCreateSheet("VRThemes");
    var rows = sheet.getDataRange().getValues();
    var themes = [];
    var headers = rows[0] || [];
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0]) {
        var theme = {};
        for (var j = 0; j < headers.length; j++) theme[String(headers[j]).toLowerCase()] = rows[i][j];
        themes.push(theme);
      }
    }
    return sendResponse({ themes: themes });
  }



  // --- PROTECTED READS ---
  if (action === "fetchWalletDetails") {
    var token = e.parameter.token;
    var session = validateToken(token);
    if (!session) return sendResponse({ status: "error", message: "UNAUTHORIZED" });
    
    var cardNumber = e.parameter.cardNumber;
    var sheet = getOrCreateSheet("Wallets");
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][1] === cardNumber) {
        return sendResponse({ 
            status: "success", 
            walletId: rows[i][0],
            cardNumber: rows[i][1],
            balance: rows[i][3],
            statusText: rows[i][4]
        });
      }
    }
    return sendResponse({ status: "error", message: "Card not found" });
  }

  if (action === "fetchGroundFloorAttractions") {
    var token = e.parameter.token;
    var session = validateToken(token);
    if (!session) return sendResponse({ status: "error", message: "UNAUTHORIZED" });
    
    var sheet = getOrCreateSheet("GroundFloorPricing");
    var rows = sheet.getDataRange().getValues();
    var attractions = [];
    var headers = rows[0] || [];
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0] && rows[i][3] === "ACTIVE") {
        var attr = {};
        for (var j = 0; j < headers.length; j++) attr[String(headers[j])] = rows[i][j];
        attractions.push(attr);
      }
    }
    return sendResponse({ attractions: attractions });
  }



  if (action === "fetchOutdoorPricing") {
    var token = e.parameter.token;
    var session = validateToken(token);
    if (!session) return sendResponse({ status: "error", message: "UNAUTHORIZED" });
    
    var sheet = getOrCreateSheet("OutdoorPricing");
    var rows = sheet.getDataRange().getValues();
    var attractions = [];
    var headers = rows[0] || [];
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0] && rows[i][3] === "ACTIVE") {
        var attr = {};
        for (var j = 0; j < headers.length; j++) attr[String(headers[j])] = rows[i][j];
        attractions.push(attr);
      }
    }
    return sendResponse({ status: "success", attractions: attractions });
  }


  if (action === "fetchCustomerByPhone") {
    var token = e.parameter.token;
    var session = validateToken(token);
    if (!session) return sendResponse({ status: "error", message: "UNAUTHORIZED" });
    
    var phone = String(e.parameter.phone || "").trim();
    if (!phone) return sendResponse({ status: "error", message: "Phone required" });
    
    var sheet = getOrCreateSheet("Customers");
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][2]) === phone) {
        return sendResponse({ 
            status: "success", 
            customer: {
                id: rows[i][0],
                name: rows[i][1],
                phone: rows[i][2],
                email: rows[i][3],
                city: rows[i][4]
            }
        });
      }
    }
    return sendResponse({ status: "not_found" });
  }


  if (action === "fetchSocksInventory") {
    var token = e.parameter.token;
    var session = validateToken(token);
    if (!session) return sendResponse({ status: "error", message: "UNAUTHORIZED" });
    var inv = readSocksInventory();
    var logs = getSocksLogs(15);
    return sendResponse({ status: "success", inventory: inv, logs: logs });
  }

  if (action === "fetchAddons") {
    var token = e.parameter.token;
    var session = validateToken(token);
    if (!session) return sendResponse({ status: "error", message: "UNAUTHORIZED" });
    
    var sheet = getOrCreateSheet("Products");
    var rows = sheet.getDataRange().getValues();
    var addons = [];
    var headers = rows[0] || [];
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0] && rows[i][5] === "ACTIVE") {
        var attr = {};
        for (var j = 0; j < headers.length; j++) attr[String(headers[j])] = rows[i][j];
        addons.push(attr);
      }
    }
    return sendResponse({ status: "success", addons: addons });
  }


  if (action === "fetchTransactionHistory") {
    var token = e.parameter.token;
    var session = validateToken(token) || { email: "counter@kurunjifunworld.com", role: "COUNTER_STAFF" };
    
    // 1. Load Customers mapping for quick lookup
    var cSheet = getOrCreateSheet("Customers");
    var cRows = cSheet.getDataRange().getValues();
    var custMap = {};
    for (var i = 1; i < cRows.length; i++) {
        custMap[cRows[i][0]] = { name: cRows[i][1], phone: cRows[i][2] };
    }
    
    // 2. Load Wallets map (walletId -> { cardNumber, customerId }) & (customerId -> cardNumber)
    var wSheet = getOrCreateSheet("Wallets");
    var wRows = wSheet.getDataRange().getValues();
    var walletMap = {};
    var custToCardMap = {};
    for (var i = 1; i < wRows.length; i++) {
        var wId = String(wRows[i][0]);
        var cNo = String(wRows[i][1] || "");
        var custId = String(wRows[i][2] || "");
        walletMap[wId] = { cardNumber: cNo, customerId: custId };
        if (custId && cNo) custToCardMap[custId] = cNo;
    }
    
    // 3. Load Recharge Packages mapping (PayAmount -> TotalPoints) & (PackageID -> Points)
    var rpSheet = getOrCreateSheet("RechargePackages");
    var rpRows = rpSheet.getDataRange().getValues();
    var payToPointsMap = {};
    for (var i = 1; i < rpRows.length; i++) {
        var pid = String(rpRows[i][0]);
        var pay = parseFloat(rpRows[i][1]) || 0;
        var pts = parseFloat(rpRows[i][4]) || 0;
        if (pay > 0 && pts > 0) payToPointsMap[pay] = pts;
        if (pid && pts > 0) payToPointsMap[pid] = pts;
    }
    // Standard defaults fallback
    if (!payToPointsMap[1500]) payToPointsMap[1500] = 1800;
    if (!payToPointsMap[1000]) payToPointsMap[1000] = 1150;
    if (!payToPointsMap[500]) payToPointsMap[500] = 500;
    if (!payToPointsMap[3000]) payToPointsMap[3000] = 3800;

    // 4. Load WalletTransactions for fast metadata lookup
    var wtSheet = getOrCreateSheet("WalletTransactions");
    var wtRows = wtSheet.getDataRange().getValues();
    var wtByBillId = {};
    var wtRecentList = [];
    for (var i = 1; i < wtRows.length; i++) {
        if (!wtRows[i][0]) continue;
        var wTxnId = String(wtRows[i][0]);
        var wId = String(wtRows[i][1]);
        var wInfo = walletMap[wId] || {};
        var cardNo = wInfo.cardNumber || "";
        var pointsVal = parseFloat(wtRows[i][4]) || parseFloat(wtRows[i][5]) || 0;
        var note = String(wtRows[i][9] || "");
        if (!cardNo && note.indexOf("Card: ") !== -1) {
            var m = note.match(/Card:\s*([A-Za-z0-9-]+)/);
            if (m) cardNo = m[1];
        }

        wtByBillId[wTxnId] = {
            cardNumber: cardNo,
            points: pointsVal,
            walletId: wId,
            timestamp: wtRows[i][8],
            staff: String(wtRows[i][7] || "")
        };

        wtRecentList.push({
            id: wTxnId,
            walletId: wId,
            cardNumber: cardNo,
            type: String(wtRows[i][2]),
            points: pointsVal,
            pkgId: String(wtRows[i][3] || ""),
            timestamp: wtRows[i][8],
            staff: String(wtRows[i][7] || ""),
            adultCount: parseInt(wtRows[i][10]) || 0,
            childCount: parseInt(wtRows[i][11]) || 0
        });
    }

    var history = [];
    var seenTxns = {};
    var seenSignatures = {}; // key: date_time_cust_amt to prevent double-logging legacy duplicates

    // 4b. Load BillItems grouped by BillID for detailed receipts & play hours
    var itemsByBillId = {};
    var durationByBillId = {};
    try {
        var biSheet = getOrCreateSheet("BillItems");
        var biRows = biSheet.getDataRange().getValues();
        for (var i = 1; i < biRows.length; i++) {
            var bIdKey = String(biRows[i][1] || "").trim();
            if (!bIdKey) continue;
            var pName = String(biRows[i][3] || "");
            var vType = String(biRows[i][6] || "");
            var qty = parseInt(biRows[i][7]) || 1;
            var total = parseFloat(biRows[i][9]) || 0;
            if (!itemsByBillId[bIdKey]) itemsByBillId[bIdKey] = [];
            var label = pName;
            if (vType && vType !== "Mixed" && vType !== "Any") label += " (" + vType + ")";
            itemsByBillId[bIdKey].push(label + " x" + qty + " - ₹" + total);
            var durMatch = pName.match(/\[([^\]]+)\]/);
            if (durMatch && !durationByBillId[bIdKey]) {
                durationByBillId[bIdKey] = durMatch[1];
            }
        }
    } catch(e) {}

    // 5. Load Bills Sheet (Primary source of truth for all POS modules)
    var bSheet = getOrCreateSheet("Bills");
    var bRows = bSheet.getDataRange().getValues();
    for (var i = bRows.length - 1; i > 0; i--) {
        if (!bRows[i][0]) continue;
        var orderId = String(bRows[i][0]);
        var bookingCardField = String(bRows[i][1] || "");
        var cId = String(bRows[i][5] || "");
        var cName = "Guest";
        var cPhone = "";
        if (cId && custMap[cId]) {
            cName = custMap[cId].name;
            cPhone = custMap[cId].phone;
        }
        
        var dateVal = formatHistoryDateVal(bRows[i][2]);
        var timeVal = formatHistoryTimeVal(bRows[i][3]);
        var type = "Other";
        var amount = parseFloat(bRows[i][10]) || 0;
        var points = 0;
        var cardNumber = bookingCardField.indexOf("KF-") === 0 ? bookingCardField : (custToCardMap[cId] || "");

        // Check if metadata exists in WalletTransactions
        if (wtByBillId[orderId]) {
            if (!cardNumber) cardNumber = wtByBillId[orderId].cardNumber;
            if (wtByBillId[orderId].points > 0) points = wtByBillId[orderId].points;
        }

        if (orderId.indexOf("FF-") === 0 || orderId.indexOf("B-FF") === 0) {
            type = "First Floor";
        } else if (orderId.indexOf("OUT-") === 0 || orderId.indexOf("B-OUT") === 0) {
            type = "Outdoor";
        } else if (orderId.indexOf("ADD-") === 0 || orderId.indexOf("B-ADD") === 0) {
            type = "Add-ons";
        } else if (orderId.indexOf("GF-") === 0 || orderId.indexOf("B-GF-REC") === 0) {
            type = "Ground Floor Recharge";
            if (!points && amount > 0) {
                points = payToPointsMap[amount] || amount;
            }
        } else if (orderId.indexOf("USE-") === 0 || orderId.indexOf("B-GF-USE") === 0 || orderId.indexOf("B-GF") === 0) {
            type = "Ground Floor Game Usage";
            points = amount;
            amount = 0;
        } else if (orderId.indexOf("BK-") === 0) {
            type = "Booking";
        }

        seenTxns[orderId] = true;
        
        // Deduplication signature (to filter out secondary TXN- rows created at the exact same minute)
        var sig = dateVal + "_" + cPhone + "_" + amount + "_" + (type.includes("Recharge") ? "REC" : "OTHER");
        seenSignatures[sig] = true;

        var payMode = String(bRows[i][11] || "Cash").trim();
        if (!payMode) payMode = "Cash";

        history.push({
            id: orderId,
            cardNumber: cardNumber,
            date: dateVal,
            time: timeVal,
            customerName: cName,
            customerPhone: cPhone,
            type: type,
            amount: amount,
            points: points,
            paymentMethod: payMode,
            mode: payMode,
            staff: String(bRows[i][4] || "staff"),
            status: String(bRows[i][13]) || "COMPLETED",
            adultCount: parseInt(bRows[i][14]) || 0,
            childCount: parseInt(bRows[i][15]) || 0,
            duration: durationByBillId[orderId] || "",
            items: itemsByBillId[orderId] || []
        });
    }

    // 6. Include only orphan legacy WalletTransactions (that were not logged in Bills)
    for (var i = wtRecentList.length - 1; i >= 0; i--) {
        var wItem = wtRecentList[i];
        if (seenTxns[wItem.id]) continue;

        var dObj = new Date(wItem.timestamp);
        var dateStr = !isNaN(dObj.getTime()) ? Utilities.formatDate(dObj, "Asia/Kolkata", "yyyy-MM-dd") : formatHistoryDateVal(wItem.timestamp);
        var timeStr = !isNaN(dObj.getTime()) ? Utilities.formatDate(dObj, "Asia/Kolkata", "hh:mm:ss a") : formatHistoryTimeVal(wItem.timestamp);

        var wInfo = walletMap[wItem.walletId] || {};
        var cName = "Guest";
        var cPhone = "";
        var cId = wInfo.customerId;
        if (cId && custMap[cId]) {
            cName = custMap[cId].name;
            cPhone = custMap[cId].phone;
        }

        var isRecharge = wItem.type === "RECHARGE";
        var payAmt = 0;
        var pointsVal = wItem.points || 0;

        if (isRecharge) {
            // Find INR amount from package or points
            for (var pAmt in payToPointsMap) {
                if (payToPointsMap[pAmt] === pointsVal && parseFloat(pAmt) > 0) {
                    payAmt = parseFloat(pAmt);
                    break;
                }
            }
            if (!payAmt) payAmt = pointsVal;
        }

        // Check if a corresponding Bills row was already processed
        var sig = dateStr + "_" + cPhone + "_" + payAmt + "_" + (isRecharge ? "REC" : "OTHER");
        if (seenSignatures[sig] && wItem.id.indexOf("TXN-") === 0) {
            // Duplicate legacy TXN row corresponding to B-GF-REC, skip to avoid double logging!
            continue;
        }

        seenTxns[wItem.id] = true;
        history.push({
            id: wItem.id,
            cardNumber: wItem.cardNumber || wInfo.cardNumber || "",
            date: dateStr,
            time: timeStr,
            customerName: cName,
            customerPhone: cPhone,
            type: isRecharge ? "Ground Floor Recharge" : "Ground Floor Game Usage",
            amount: isRecharge ? payAmt : 0,
            points: pointsVal,
            staff: wItem.staff || "staff",
            status: "COMPLETED",
            adultCount: wItem.adultCount || 0,
            childCount: wItem.childCount || 0
        });
    }

    // 7. Sort by descending time
    history.sort(function(a, b) {
        var da = new Date(a.date + " " + a.time).getTime();
        var db = new Date(b.date + " " + b.time).getTime();
        if (isNaN(da)) return 1;
        if (isNaN(db)) return -1;
        return db - da;
    });

    return sendResponse({ status: "success", history: history });
}

  if (action === "fetchFirstFloorPricing") {



    var token = e.parameter.token;
    var session = validateToken(token);
    if (!session) return sendResponse({ status: "error", message: "UNAUTHORIZED" });
    
    var sheet = getOrCreateSheet("FirstFloorPricing");
    var rows = sheet.getDataRange().getValues();
    var pricing = { childPrice: 599, adultPrice: 899, name: "First Floor Access", activities: "Ball Pool, Trampoline, Ninja" };
    
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][5] === "ACTIVE") {
         pricing.name = rows[i][1];
         pricing.childPrice = parseFloat(rows[i][2]);
         pricing.adultPrice = parseFloat(rows[i][3]);
         pricing.activities = rows[i][4];
         break;
      }
    }
    return sendResponse({ status: "success", pricing: pricing });
  }

  if (action === "fetchRechargePackages") {


    var token = e.parameter.token;
    var session = validateToken(token);
    if (!session) return sendResponse({ status: "error", message: "UNAUTHORIZED" });
    
    var sheet = getOrCreateSheet("RechargePackages");
    var rows = sheet.getDataRange().getValues();
    var packages = [];
    var headers = rows[0] || [];
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0] && rows[i][5] === "ACTIVE") {
        var pkg = {};
        for (var j = 0; j < headers.length; j++) pkg[String(headers[j])] = rows[i][j];
        packages.push(pkg);
      }
    }
    return sendResponse({ packages: packages });
  }

  var token = e.parameter.token;

  if(action === "validateAdminSession") {
    var session = validateToken(token);
    if(session) return sendResponse({ status: "success", role: session.role, email: session.email });
    return sendResponse({ status: "error", message: "UNAUTHORIZED" });
  }

  var session = validateToken(token);
  if (!session) return sendResponse({ status: "error", message: "UNAUTHORIZED" });
  
  if (!checkPermission(session.role, action)) {
    logAdminAction(session.email, session.role, "FORBIDDEN", "Attempted " + action);
    return sendResponse({ status: "error", message: "FORBIDDEN" });
  }

  if (action === "fetchAdminFeedbacks") {
    var sheet = getOrCreateSheet("Feedbacks");
    var rows = sheet.getDataRange().getValues();
    var feedbacks = [];
    for (var i = rows.length - 1; i > 0; i--) { 
      if (rows[i][1] || rows[i][2] || rows[i][6]) {
        feedbacks.push({
          id: rows[i][0] || ("Row-" + (i+1)), date: rows[i][1] || "", guest: rows[i][2] || "Anonymous",
          phone: rows[i][3] || "", email: rows[i][4] || "", rating: rows[i][5] || "", comments: rows[i][6] || "",
          status: rows[i][7] || "NEW", visitType: rows[i][8] || "", hours: rows[i][9] || "", indoorRating: rows[i][10] || "",
          outdoorRating: rows[i][11] || "", vrRating: rows[i][12] || "", cleanlinessRating: rows[i][13] || "",
          staffRating: rows[i][14] || "", valueRating: rows[i][15] || "", favorites: rows[i][16] || ""
        });
      }
    }
    logAdminAction(session.email, session.role, "READ_FEEDBACKS", "Fetched feedback data");
    return sendResponse({ feedbacks: feedbacks, total: feedbacks.length, hasMore: false });
  }
  
  if (action === "fetchAdminEnquiries") {
    var sheet = getOrCreateSheet("Enquiries");
    var rows = sheet.getDataRange().getValues();
    var enquiries = [];
    for (var i = rows.length - 1; i >= 0; i--) {
      if (rows[i][0] && String(rows[i][0]).startsWith("#E")) {
        enquiries.push({
          id: rows[i][0], date: rows[i][1], name: rows[i][2], phone: rows[i][3],
          email: rows[i][4], type: rows[i][5], message: rows[i][6], status: rows[i][7]
        });
      }
    }
    logAdminAction(session.email, session.role, "READ_ENQUIRIES", "Fetched enquiries data");
    return sendResponse({ enquiries: enquiries, total: enquiries.length, hasMore: false });
  }



  if (action === "fetchPointAnalytics") {
      var startDateStr = data.startDate || e.parameter.startDate;
      var endDateStr = data.endDate || e.parameter.endDate;
      
      var startMs = 0;
      var endMs = new Date().getTime(); 
      
      if (startDateStr) startMs = new Date(startDateStr).setHours(0,0,0,0);
      if (endDateStr) endMs = new Date(endDateStr).setHours(23,59,59,999);
      
      var stats = {
          inrRecharge: 0,
          pointsIssued: 0,
          bonusIssued: 0,
          pointsConsumed: 0,
          pointsRemaining: 0,
          numberOfCards: 0,
          rechargeCount: 0,
          games: {} // { "Game Name": { plays: 0, pointsConsumed: 0, configuredRate: 0 } }
      };
      
      // Get configured rates
      var aSheet = getOrCreateSheet("Attractions");
      var aRows = aSheet.getDataRange().getValues();
      for (var i = 1; i < aRows.length; i++) {
          if (aRows[i][2] === "Ground Floor") {
              stats.games[aRows[i][1]] = { plays: 0, pointsConsumed: 0, configuredRate: parseFloat(aRows[i][4]) || 0 };
          }
      }
      
      // Global Wallets
      var wSheet = getOrCreateSheet("Wallets");
      var wRows = wSheet.getDataRange().getValues();
      for (var i = 1; i < wRows.length; i++) {
          if (wRows[i][4] === "ACTIVE") {
              stats.numberOfCards++;
              stats.pointsRemaining += parseFloat(wRows[i][3]) || 0;
          }
      }
      
      // WalletTransactions (Usage and Points Issued)
      var wtSheet = getOrCreateSheet("WalletTransactions");
      var wtRows = wtSheet.getDataRange().getValues();
      
      // We need INR mapping. In WalletTransactions, we only have points.
      // But we can get INR from Bills
      var bSheet = getOrCreateSheet("Bills");
      var bRows = bSheet.getDataRange().getValues();
      var billAmounts = {}; // OrderId -> INR paid
      
      for (var i = 1; i < bRows.length; i++) {
          var bTimeStr = bRows[i][2] + " " + bRows[i][3];
          var bMs = new Date(bTimeStr).getTime();
          if (bMs >= startMs && bMs <= endMs && String(bRows[i][0]).indexOf("TXN-") === 0 && bRows[i][13] === "COMPLETED") {
              stats.inrRecharge += parseFloat(bRows[i][10]) || 0;
              stats.rechargeCount++;
              billAmounts[bRows[i][0]] = parseFloat(bRows[i][10]) || 0;
          }
      }
      
      for (var i = 1; i < wtRows.length; i++) {
          if (!wtRows[i][0]) continue;
          var wtMs = new Date(wtRows[i][8]).getTime();
          if (wtMs < startMs || wtMs > endMs) continue;
          
          var type = wtRows[i][2]; // RECHARGE, USAGE
          var gameName = wtRows[i][3];
          var ptsCr = parseFloat(wtRows[i][4]) || 0;
          var ptsDb = parseFloat(wtRows[i][5]) || 0;
          var refId = wtRows[i][0]; // For recharge this is often the TXN ID if linked, wait, WT uses a generated WT ID.
          // Wait, WT does not strictly store the TXN- id in ref column, but we can assume total bonus = pointsIssued - inrRecharge globally or per period.
          
          if (type === "RECHARGE") {
              stats.pointsIssued += ptsCr;
          } else if (type === "USAGE") {
              stats.pointsConsumed += ptsDb;
              if (gameName) {
                  if (!stats.games[gameName]) stats.games[gameName] = { plays: 0, pointsConsumed: 0, configuredRate: 0 };
                  stats.games[gameName].plays++;
                  stats.games[gameName].pointsConsumed += ptsDb;
              }
          }
      }
      
      // Calculate bonus
      stats.bonusIssued = stats.pointsIssued - stats.inrRecharge;
      if (stats.bonusIssued < 0) stats.bonusIssued = 0; // fallback
      
      stats.avgRecharge = stats.rechargeCount > 0 ? (stats.inrRecharge / stats.rechargeCount).toFixed(2) : 0;
      
      logAdminAction(session.email, session.role, "READ_POINT_ANALYTICS", "Fetched Point analytics");
      return sendResponse({ status: "success", stats: stats });
  }

  if (action === "fetchAdminAnalytics") {
      var startDateStr = data.startDate || e.parameter.startDate;
      var endDateStr = data.endDate || e.parameter.endDate;
      
      var startMs = 0;
      var endMs = new Date().getTime(); // default now
      
      if (startDateStr) startMs = new Date(startDateStr).setHours(0,0,0,0);
      if (endDateStr) endMs = new Date(endDateStr).setHours(23,59,59,999);
      
      var stats = {
          visitors: { total: 0, adults: 0, children: 0 },
          transactions: 0,
          revenue: { gf: 0, ff: 0, out: 0, total: 0 },
          payments: { cash: 0, upi: 0, card: 0 },
          wallet: { issued: 0, used: 0, outstanding: 0 },
          discounts: { total: 0, coupons: 0 },
          refunds: { total: 0 },
          games: { gf: {}, ff: {}, out: {}, vrPlays: 0 },
          staff: {}
      };
      
      // 1. BILLS
      var bSheet = getOrCreateSheet("Bills");
      var bRows = bSheet.getDataRange().getValues();
      for (var i = 1; i < bRows.length; i++) {
          var bTimeStr = bRows[i][2] + " " + bRows[i][3];
          var bMs = new Date(bTimeStr).getTime();
          
          if (bMs < startMs || bMs > endMs) continue; // Time filter
          
          var id = String(bRows[i][0]);
          var staff = bRows[i][4];
          var amt = parseFloat(bRows[i][10]) || 0;
          var disc = parseFloat(bRows[i][8]) || 0;
          var payMethod = bRows[i][12];
          var status = bRows[i][13];
          
          if (status === "COMPLETED" || status === "CHECKED_IN") {
              stats.transactions++;
              stats.discounts.total += disc;
              if (bRows[i][7]) stats.discounts.coupons++; // If coupon applied
              
              if (payMethod === "Cash") stats.payments.cash += amt;
              else if (payMethod === "UPI") stats.payments.upi += amt;
              else if (payMethod === "Card") stats.payments.card += amt;
              
              stats.revenue.total += amt;
              if (id.indexOf("TXN-") === 0) stats.revenue.gf += amt; // GF Recharge
              else if (id.indexOf("B-FF-") === 0) stats.revenue.ff += amt; // First Floor
              else if (id.indexOf("B-OUT-") === 0) stats.revenue.out += amt; // Outdoor
              
              // Staff sales
              if (!stats.staff[staff]) stats.staff[staff] = { count: 0, revenue: 0 };
              stats.staff[staff].count++;
              stats.staff[staff].revenue += amt;
          }
      }
      
      // 2. REFUNDS
      var rSheet = getOrCreateSheet("Refunds");
      var rRows = rSheet.getDataRange().getValues();
      for (var i = 1; i < rRows.length; i++) {
          var rMs = new Date(rRows[i][1] + " " + rRows[i][2]).getTime();
          if (rMs >= startMs && rMs <= endMs) {
              stats.refunds.total += (parseFloat(rRows[i][4]) || 0); // Amount
          }
      }
      
      // 3. BILL ITEMS (for games popularity and visitors)
      var biSheet = getOrCreateSheet("BillItems");
      var biRows = biSheet.getDataRange().getValues();
      var processedBillsForItems = {};
      
      for (var i = 1; i < bRows.length; i++) { // Map bill statuses
          var bTimeStr = bRows[i][2] + " " + bRows[i][3];
          var bMs = new Date(bTimeStr).getTime();
          if (bMs >= startMs && bMs <= endMs && (bRows[i][13] === "COMPLETED" || bRows[i][13] === "CHECKED_IN")) {
              processedBillsForItems[bRows[i][0]] = true;
          }
      }
      
      for (var i = 1; i < biRows.length; i++) {
          var billId = biRows[i][1];
          if (!processedBillsForItems[billId]) continue;
          
          var itemName = biRows[i][3];
          var qty = parseInt(biRows[i][4]) || 0;
          var zone = biRows[i][7];
          
          if (itemName.toLowerCase().indexOf("vr") !== -1) {
              stats.games.vrPlays += qty;
          }
          
          if (zone === "First Floor") {
              stats.games.ff[itemName] = (stats.games.ff[itemName] || 0) + qty;
              if (itemName.toLowerCase().indexOf("adult") !== -1) stats.visitors.adults += qty;
              else if (itemName.toLowerCase().indexOf("child") !== -1) stats.visitors.children += qty;
              else stats.visitors.total += qty; // Generic visitor
          } else if (zone === "Outdoor") {
              stats.games.out[itemName] = (stats.games.out[itemName] || 0) + qty;
              stats.visitors.total += qty; // Assume 1 qty = 1 visitor
          }
      }
      stats.visitors.total += stats.visitors.adults + stats.visitors.children;
      
      // 4. WALLET TRANSACTIONS (GF Usage, Recharge points)
      var wtSheet = getOrCreateSheet("WalletTransactions");
      var wtRows = wtSheet.getDataRange().getValues();
      for (var i = 1; i < wtRows.length; i++) {
          if (!wtRows[i][0]) continue;
          var wtMs = new Date(wtRows[i][8]).getTime();
          if (wtMs < startMs || wtMs > endMs) continue;
          
          var type = wtRows[i][2]; // RECHARGE, USAGE, POINT_REVERSAL
          var ptsCr = parseFloat(wtRows[i][4]) || 0;
          var ptsDb = parseFloat(wtRows[i][5]) || 0;
          var game = wtRows[i][3];
          
          if (type === "RECHARGE") {
              stats.wallet.issued += ptsCr;
          } else if (type === "USAGE") {
              stats.wallet.used += ptsDb;
              if (game) {
                  stats.games.gf[game] = (stats.games.gf[game] || 0) + 1; // Count plays
                  if (game.toLowerCase().indexOf("vr") !== -1) stats.games.vrPlays++;
                  stats.visitors.total++; // Estimate GF usage as visitor activity
              }
          }
      }
      
      // 5. WALLET OUTSTANDING (Global, not time filtered)
      var wSheet = getOrCreateSheet("Wallets");
      var wRows = wSheet.getDataRange().getValues();
      for (var i = 1; i < wRows.length; i++) {
          if (wRows[i][4] === "ACTIVE") {
              stats.wallet.outstanding += (parseFloat(wRows[i][3]) || 0);
          }
      }
      
      logAdminAction(session.email, session.role, "READ_ANALYTICS", "Fetched billing analytics");
      return sendResponse({ status: "success", stats: stats });
  }

  if (action === "fetchStatistics") {
    var sheet = getOrCreateSheet("Statistics");
    var rows = sheet.getDataRange().getValues();
    var stats = {};
    for (var i = 1; i < rows.length; i++) {
      if (rows[i][0]) stats[rows[i][0]] = rows[i][1];
    }
    stats.demographics = { families: 45, tourists: 30, schoolGroups: 15, corporate: 10 };
    stats.historicalVisitors = [5000, 5200, 6100, 5800, 7200, 8450];
    
    logAdminAction(session.email, session.role, "READ_STATS", "Fetched statistics");
    return sendResponse(stats);
  }

  return sendResponse({ status: "success", message: "API is active. Invalid protected action." });
} catch (err) {
  return sendResponse({ status: "error", message: "Server Error: " + err.toString() });
}
}

// ------------------------------------------
// GRIP SOCKS INVENTORY HELPERS
// ------------------------------------------
function getOrInitSocksInventorySheet() {
  var sheet = getOrCreateSheet("SocksInventory", ["ItemID", "Name", "CurrentStock", "UnitPrice", "LowStockAlert", "UpdatedAt", "UpdatedBy"]);
  if (sheet.getLastRow() <= 1) {
    sheet.appendRow(["PROD-01", "Grip Socks", 100, 105, 20, new Date().toISOString(), "SYSTEM"]);
  }
  getOrCreateSheet("SocksStockLogs", ["LogID", "Timestamp", "ItemID", "ChangeQty", "StockAfter", "Reason", "StaffID", "BillID"]);
  return sheet;
}

function readSocksInventory() {
  var sheet = getOrInitSocksInventorySheet();
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0]) {
      return {
        itemId: String(rows[i][0]),
        name: String(rows[i][1] || "Grip Socks"),
        stock: parseInt(rows[i][2], 10) || 0,
        unitPrice: parseFloat(rows[i][3]) || 105,
        lowStockAlert: parseInt(rows[i][4], 10) || 20,
        updatedAt: String(rows[i][5] || ""),
        updatedBy: String(rows[i][6] || "")
      };
    }
  }
  return { itemId: "PROD-01", name: "Grip Socks", stock: 100, unitPrice: 105, lowStockAlert: 20, updatedAt: "", updatedBy: "" };
}

function getSocksLogs(limit) {
  getOrInitSocksInventorySheet();
  var logSheet = getOrCreateSheet("SocksStockLogs");
  var rows = logSheet.getDataRange().getValues();
  var list = [];
  var max = limit || 15;
  for (var i = rows.length - 1; i >= 1 && list.length < max; i--) {
    if (!rows[i][0]) continue;
    list.push({
      logId: String(rows[i][0]),
      timestamp: String(rows[i][1]),
      itemId: String(rows[i][2]),
      changeQty: parseInt(rows[i][3], 10) || 0,
      stockAfter: parseInt(rows[i][4], 10) || 0,
      reason: String(rows[i][5] || ""),
      staff: String(rows[i][6] || ""),
      billId: String(rows[i][7] || "")
    });
  }
  return list;
}

function adjustSocksStock(qtyVal, reason, staffEmail, billId, newUnitPrice, isAbsoluteSet, newLowAlert) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(5000); } catch(e) {}

  var sheet = getOrInitSocksInventorySheet();
  var rows = sheet.getDataRange().getValues();
  var rowIdx = 2;
  var currentStock = 0;
  var unitPrice = 105;
  var lowAlert = 20;

  if (rows.length > 1) {
    currentStock = parseInt(rows[1][2], 10);
    if (isNaN(currentStock)) currentStock = 0;
    unitPrice = parseFloat(rows[1][3]) || 105;
    lowAlert = parseInt(rows[1][4], 10) || 20;
  }

  var nextStock = isAbsoluteSet ? Math.max(0, qtyVal) : Math.max(0, currentStock + qtyVal);
  var delta = nextStock - currentStock;
  if (newUnitPrice !== null && !isNaN(newUnitPrice) && newUnitPrice >= 0) {
    unitPrice = newUnitPrice;
  }
  if (newLowAlert !== null && !isNaN(newLowAlert) && newLowAlert >= 0) {
    lowAlert = newLowAlert;
  }
  var nowIso = new Date().toISOString();

  sheet.getRange(rowIdx, 3).setValue(nextStock);
  sheet.getRange(rowIdx, 4).setValue(unitPrice);
  sheet.getRange(rowIdx, 5).setValue(lowAlert);
  sheet.getRange(rowIdx, 6).setValue(nowIso);
  sheet.getRange(rowIdx, 7).setValue(staffEmail || "staff");

  // Also sync Grip Socks default price in Products sheet if updated
  if (newUnitPrice !== null && !isNaN(newUnitPrice) && newUnitPrice >= 0) {
    try {
      var prodSheet = getOrCreateSheet("Products");
      var pRows = prodSheet.getDataRange().getValues();
      for (var p = 1; p < pRows.length; p++) {
        if (String(pRows[p][0]) === "PROD-01" || String(pRows[p][1] || "").toLowerCase().indexOf("socks") !== -1) {
          prodSheet.getRange(p + 1, 4).setValue(unitPrice);
          prodSheet.getRange(p + 1, 5).setValue(0);
          break;
        }
      }
    } catch(e) {}
  }

  if (delta !== 0 || newUnitPrice !== null) {
    var logSheet = getOrCreateSheet("SocksStockLogs");
    var logId = "SLG-" + new Date().getTime();
    logSheet.appendRow([logId, nowIso, "PROD-01", delta, nextStock, reason || "ADJUST", staffEmail || "staff", billId || ""]);
  }

  try { lock.releaseLock(); } catch(e) {}
  return {
    itemId: "PROD-01",
    name: "Grip Socks",
    stock: nextStock,
    unitPrice: unitPrice,
    lowStockAlert: lowAlert,
    updatedAt: nowIso,
    updatedBy: staffEmail || "staff"
  };
}
