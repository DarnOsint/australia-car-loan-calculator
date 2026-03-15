/**
 * Australian Car Loan Calculator — app.js
 * Pure vanilla JS. All calculations run client-side.
 *
 * 2025 Luxury Car Tax thresholds (ATO):
 *   Standard:        $76,950
 *   Fuel-efficient:  $89,332
 * LCT rate: 33% on the amount above the threshold (GST-inclusive value).
 */

(function () {
  "use strict";

  // ── Constants ───────────────────────────────────────────────
  const LCT_THRESHOLD_STANDARD = 76950;
  const LCT_THRESHOLD_FUEL_EFFICIENT = 89332;
  const LCT_RATE = 0.33;

  // ── DOM refs ────────────────────────────────────────────────
  const $  = (id) => document.getElementById(id);

  const vehiclePriceEl   = $("vehiclePrice");
  const depositEl        = $("deposit");
  const interestRateEl   = $("interestRate");
  const loanTermEl       = $("loanTerm");
  const loanTermDisplay  = $("loanTermDisplay");
  const balloonEl        = $("balloonPercent");
  const balloonDisplay   = $("balloonDisplay");
  const frequencyEl      = $("frequency");
  const fuelEfficientEl  = $("fuelEfficient");
  const calculateBtn     = $("calculateBtn");

  // Result elements
  const repaymentLabel   = $("repaymentLabel");
  const repaymentAmount  = $("repaymentAmount");
  const loanAmountEl     = $("loanAmount");
  const totalInterestEl  = $("totalInterest");
  const totalCostEl      = $("totalCost");
  const lctWarningEl     = $("lctWarning");
  const balloonCmpEl     = $("balloonComparison");
  const scheduleBody     = $("scheduleBody");

  // ── Helpers ─────────────────────────────────────────────────

  /** Format number as Australian currency. */
  function fmt(n) {
    return "$" + Number(n).toLocaleString("en-AU", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  /**
   * Calculate the periodic repayment for a loan with an optional balloon.
   *
   * Uses the standard amortisation formula adjusted for a future balloon (FV):
   *   PMT = [ PV * r - FV * r / ((1+r)^n - 1) ] / [ 1 - 1/(1+r)^n ]
   *
   * When balloon = 0 this simplifies to the classic PMT formula.
   *
   * @param {number} principal   – loan amount (PV)
   * @param {number} annualRate  – annual interest rate as a decimal (e.g. 0.075)
   * @param {number} totalPeriods – total number of payment periods
   * @param {number} balloon     – balloon/residual amount due at end
   * @returns {number} periodic payment amount
   */
  function calcRepayment(principal, annualRate, totalPeriods, balloon) {
    if (annualRate === 0) {
      return (principal - balloon) / totalPeriods;
    }

    // periodicRate is per-period (month/fortnight/week already handled by caller via totalPeriods)
    // BUT we need the rate per the same period.  Caller should pass the periodic rate.
    // Re-interpreting: annualRate here is actually the periodic rate.
    var r = annualRate;
    var n = totalPeriods;
    var pv = principal;
    var fv = balloon;

    var powRn = Math.pow(1 + r, n);
    var pmt = (pv * r * powRn - fv * r) / (powRn - 1);
    return pmt;
  }

  /**
   * Build a yearly amortisation schedule.
   * Returns an array of { year, principalPaid, interestPaid, balance }.
   */
  function buildSchedule(principal, periodicRate, totalMonths, monthlyPayment, balloon) {
    var balance = principal;
    var schedule = [];
    var years = Math.ceil(totalMonths / 12);

    for (var y = 1; y <= years; y++) {
      var yearPrincipal = 0;
      var yearInterest = 0;
      var periodsThisYear = (y < years) ? 12 : (totalMonths - (years - 1) * 12);

      for (var m = 0; m < periodsThisYear; m++) {
        var interestPortion = balance * periodicRate;
        var principalPortion = monthlyPayment - interestPortion;
        yearInterest += interestPortion;
        yearPrincipal += principalPortion;
        balance -= principalPortion;
        if (balance < 0.01) balance = 0;
      }

      // On the last year, the remaining balance should equal the balloon
      schedule.push({
        year: y,
        principalPaid: yearPrincipal,
        interestPaid: yearInterest,
        balance: balance,
      });
    }

    return schedule;
  }

  /**
   * Compute total interest paid over the life of the loan (monthly basis).
   */
  function totalInterestPaid(monthlyPayment, totalMonths, principal, balloon) {
    return monthlyPayment * totalMonths + balloon - principal;
  }

  // ── Frequency helpers ───────────────────────────────────────

  function periodsPerYear(freq) {
    switch (freq) {
      case "fortnightly": return 26;
      case "weekly":      return 52;
      default:            return 12;
    }
  }

  function frequencyLabel(freq) {
    switch (freq) {
      case "fortnightly": return "Fortnightly Repayment";
      case "weekly":      return "Weekly Repayment";
      default:            return "Monthly Repayment";
    }
  }

  // ── Main calculation ────────────────────────────────────────

  function calculate() {
    var price       = parseFloat(vehiclePriceEl.value) || 0;
    var deposit     = parseFloat(depositEl.value) || 0;
    var annualRate  = (parseFloat(interestRateEl.value) || 0) / 100;
    var years       = parseInt(loanTermEl.value, 10) || 5;
    var balloonPct  = parseInt(balloonEl.value, 10) || 0;
    var freq        = frequencyEl.value;
    var isFuelEff   = fuelEfficientEl.checked;

    var loanPrincipal = Math.max(price - deposit, 0);
    var balloonAmt    = loanPrincipal * (balloonPct / 100);

    // ── LCT check ──
    var lctThreshold = isFuelEff ? LCT_THRESHOLD_FUEL_EFFICIENT : LCT_THRESHOLD_STANDARD;
    if (price > lctThreshold) {
      var lctPayable = (price - lctThreshold) * LCT_RATE;
      lctWarningEl.style.display = "block";
      lctWarningEl.innerHTML =
        "<strong>Luxury Car Tax applies.</strong> " +
        "The vehicle price exceeds the 2025 LCT threshold of " + fmt(lctThreshold) +
        (isFuelEff ? " (fuel-efficient)" : " (standard)") + ". " +
        "Estimated LCT payable: <strong>" + fmt(lctPayable) + "</strong> (33% on the excess). " +
        "LCT is typically included in the purchase price by the dealer.";
    } else {
      lctWarningEl.style.display = "none";
    }

    // ── Monthly calculation (base for schedule & totals) ──
    var monthlyRate    = annualRate / 12;
    var totalMonths    = years * 12;
    var monthlyPayment = calcRepayment(loanPrincipal, monthlyRate, totalMonths, balloonAmt);
    var totalInt       = totalInterestPaid(monthlyPayment, totalMonths, loanPrincipal, balloonAmt);
    var totalAll       = deposit + monthlyPayment * totalMonths + balloonAmt;

    // ── Convert to display frequency ──
    var ppYear       = periodsPerYear(freq);
    var periodicRate = annualRate / ppYear;
    var totalPeriods = years * ppYear;
    var displayPayment = calcRepayment(loanPrincipal, periodicRate, totalPeriods, balloonAmt);

    // ── Populate results ──
    repaymentLabel.textContent  = frequencyLabel(freq);
    repaymentAmount.textContent = fmt(displayPayment);
    loanAmountEl.textContent    = fmt(loanPrincipal);
    totalInterestEl.textContent = fmt(totalInt);
    totalCostEl.textContent     = fmt(totalAll);

    // ── Balloon comparison ──
    if (balloonPct > 0) {
      balloonCmpEl.style.display = "block";

      // Without balloon
      var monthlyNoBalloon = calcRepayment(loanPrincipal, monthlyRate, totalMonths, 0);
      var totalIntNoBalloon = totalInterestPaid(monthlyNoBalloon, totalMonths, loanPrincipal, 0);
      var totalNoBalloon    = deposit + monthlyNoBalloon * totalMonths;

      var displayNoBalloon = calcRepayment(loanPrincipal, periodicRate, totalPeriods, 0);

      $("cmpRepayWith").textContent     = fmt(displayPayment);
      $("cmpRepayWithout").textContent  = fmt(displayNoBalloon);
      $("cmpInterestWith").textContent  = fmt(totalInt);
      $("cmpInterestWithout").textContent = fmt(totalIntNoBalloon);
      $("cmpBalloonAmt").textContent    = fmt(balloonAmt);
      $("cmpTotalWith").textContent     = fmt(totalAll);
      $("cmpTotalWithout").textContent  = fmt(totalNoBalloon);
    } else {
      balloonCmpEl.style.display = "none";
    }

    // ── Schedule (always monthly basis) ──
    var schedule = buildSchedule(loanPrincipal, monthlyRate, totalMonths, monthlyPayment, balloonAmt);
    scheduleBody.innerHTML = "";
    schedule.forEach(function (row) {
      var tr = document.createElement("tr");
      tr.innerHTML =
        "<td>" + row.year + "</td>" +
        "<td>" + fmt(row.principalPaid) + "</td>" +
        "<td>" + fmt(row.interestPaid) + "</td>" +
        "<td>" + fmt(row.balance) + "</td>";
      scheduleBody.appendChild(tr);
    });
  }

  // ── Event listeners ─────────────────────────────────────────

  loanTermEl.addEventListener("input", function () {
    loanTermDisplay.textContent = this.value;
  });

  balloonEl.addEventListener("input", function () {
    balloonDisplay.textContent = this.value;
  });

  calculateBtn.addEventListener("click", calculate);

  // Also recalculate on Enter key in any input
  document.querySelectorAll("input[type='number']").forEach(function (el) {
    el.addEventListener("keydown", function (e) {
      if (e.key === "Enter") calculate();
    });
  });

  // ── Initial calculation on page load ────────────────────────
  calculate();
})();
