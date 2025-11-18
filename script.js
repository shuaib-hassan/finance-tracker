// Finance Tracker - script.js
// Single-file frontend app using localStorage

// Data arrays
let products = [];
let sales = [];
let expenses = [];
let ledger = [];

// Charts
let salesChart = null;
let profitChart = null;

// Helpers
function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function saveToLocalStorage() {
    localStorage.setItem('products', JSON.stringify(products));
    localStorage.setItem('sales', JSON.stringify(sales));
    localStorage.setItem('expenses', JSON.stringify(expenses));
    localStorage.setItem('ledger', JSON.stringify(ledger));
}

function loadFromLocalStorage() {
    products = JSON.parse(localStorage.getItem('products') || '[]');
    sales = JSON.parse(localStorage.getItem('sales') || '[]');
    expenses = JSON.parse(localStorage.getItem('expenses') || '[]');
    ledger = JSON.parse(localStorage.getItem('ledger') || '[]');
}

function formatCurrency(v) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v || 0);
}

function formatDateInput(d) {
    if (!d) return '';
    const date = new Date(d);
    return date.toISOString().split('T')[0];
}

function formatDatePretty(d) {
    if (!d) return '-';
    const date = new Date(d);
    return date.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function showToast(message, type = 'info') {
    // Simple alert inside top-right of page
    const containerId = 'ft-alerts';
    let container = document.getElementById(containerId);
    if (!container) {
        container = document.createElement('div');
        container.id = containerId;
        container.style.position = 'fixed';
        container.style.top = '1rem';
        container.style.right = '1rem';
        container.style.zIndex = 9999;
        document.body.appendChild(container);
    }
    const el = document.createElement('div');
    el.className = `alert alert-${type}`;
    el.style.marginBottom = '0.5rem';
    el.innerText = message;
    container.appendChild(el);
    setTimeout(() => { el.remove(); }, 4000);
}

// Core functions
function addProduct({ id, name, category, buyingPrice, sellingPrice, quantity, date }) {
    if (!name) return;
    if (!id) id = uid();
    const existing = products.find(p => p.id === id);
    if (existing) {
        existing.name = name;
        existing.category = category;
        existing.cost = Number(buyingPrice) || 0;
        existing.price = Number(sellingPrice) || 0;
        existing.quantity = Number(quantity) || 0;
        existing.updatedAt = new Date().toISOString();
    } else {
        products.push({
            id,
            name,
            category: category || '',
            cost: Number(buyingPrice) || 0,
            price: Number(sellingPrice) || 0,
            quantity: Number(quantity) || 0,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        });

        // Add ledger entry for stock-in
        const value = (Number(buyingPrice) || 0) * (Number(quantity) || 0);
        if (value > 0) {
            const entry = {
                id: uid(),
                type: 'stock-in',
                description: `Stock-in: ${quantity} x ${name}`,
                amount: -value, // expense for purchasing stock
                date: date || new Date().toISOString(),
                balance: 0, // will be recalculated
                referenceId: id // link ledger entry to product id
            };
            ledger.push(entry);
            recalcLedgerBalances();
        }
    }
    saveToLocalStorage();
    renderAll();
}

function recordSale({ productId, quantity, date, sellingPrice }) {
    const product = products.find(p => p.id === productId);
    if (!product) {
        showToast('Product not found', 'danger');
        return false;
    }
    quantity = Number(quantity) || 0;
    if (quantity <= 0) {
        showToast('Quantity must be at least 1', 'warning');
        return false;
    }
    if (product.quantity < quantity) {
        showToast(`Not enough stock. Only ${product.quantity} available.`, 'danger');
        return false;
    }

    sellingPrice = Number(sellingPrice) || product.price || 0;
    const total = sellingPrice * quantity;
    const profit = (sellingPrice - (product.cost || 0)) * quantity;

    const sale = {
        id: uid(),
        productId: product.id,
        productName: product.name,
        quantity,
        price: sellingPrice,
        total,
        profit,
        date: date || new Date().toISOString(),
        createdAt: new Date().toISOString()
    };

    sales.push(sale);

    // Deduct stock
    product.quantity -= quantity;
    product.updatedAt = new Date().toISOString();

    // Ledger entry for sale (income)
    const entry = {
        id: uid(),
        type: 'sale',
        description: `Sale: ${quantity} x ${product.name}`,
        amount: total,
        date: sale.date,
        balance: 0,
        referenceId: sale.id // link to sale id for safer removal
    };
    ledger.push(entry);
    recalcLedgerBalances();

    saveToLocalStorage();
    renderAll();
    return true;
}

function addExpense({ description, amount, date, category }) {
    amount = Number(amount) || 0;
    if (!description || amount <= 0) return false;

    const expense = {
        id: uid(),
        description,
        amount,
        category: category || 'Other',
        date: date || new Date().toISOString(),
        createdAt: new Date().toISOString()
    };

    expenses.push(expense);

    // Ledger entry (negative amount)
    const entry = {
        id: uid(),
        type: 'expense',
        description: `Expense: ${description}`,
        amount: -amount,
        date: expense.date,
        balance: 0,
        referenceId: expense.id
    };
    ledger.push(entry);
    recalcLedgerBalances();

    saveToLocalStorage();
    renderAll();
    return true;
}

function recalcLedgerBalances() {
    // Sort ledger by date ascending
    ledger.sort((a, b) => new Date(a.date) - new Date(b.date));
    let running = 0;
    ledger.forEach(entry => {
        running += Number(entry.amount) || 0;
        entry.balance = Number(running.toFixed(2));
    });
    // Keep ledger sorted newest first for display convenience by other functions
    saveToLocalStorage();
}

// Rendering
function renderDashboard() {
    // Totals
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - (now.getDay()));
    startOfWeek.setHours(0,0,0,0);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const salesToday = sales.filter(s => new Date(s.date) >= startOfToday);
    const salesWeek = sales.filter(s => new Date(s.date) >= startOfWeek);
    const salesMonth = sales.filter(s => new Date(s.date) >= startOfMonth);

    const profitFromSales = arr => arr.reduce((acc, s) => acc + (s.profit || 0), 0);
    const expenseTotalFromRange = (arr) => arr.reduce((acc, e) => acc + (e.amount || 0), 0);

    const todayProfit = profitFromSales(salesToday) - expenses.filter(e => new Date(e.date) >= startOfToday).reduce((a,b)=>a+(b.amount||0),0);
    const weeklyProfit = profitFromSales(salesWeek) - expenses.filter(e => new Date(e.date) >= startOfWeek).reduce((a,b)=>a+(b.amount||0),0);
    const monthlyProfit = profitFromSales(salesMonth) - expenses.filter(e => new Date(e.date) >= startOfMonth).reduce((a,b)=>a+(b.amount||0),0);

    const itemsSoldToday = salesToday.reduce((a,s)=>a+s.quantity,0);

    const lowStock = products.filter(p => p.quantity <= 3);

    // Best-selling product
    const productSales = {};
    sales.forEach(s => { productSales[s.productId] = (productSales[s.productId] || 0) + s.quantity; });
    let bestSelling = null;
    let bestQty = 0;
    Object.keys(productSales).forEach(pid => {
        if (productSales[pid] > bestQty) {
            bestQty = productSales[pid];
            bestSelling = products.find(p => p.id === pid) || { name: '(deleted)' };
        }
    });

    // Update DOM
    const elToday = document.getElementById('today-profit');
    const elWeek = document.getElementById('weekly-profit');
    const elMonth = document.getElementById('monthly-profit');
    const elItems = document.getElementById('items-sold-today');
    const elLowStockList = document.getElementById('low-stock-items');

    if (elToday) elToday.textContent = formatCurrency(todayProfit);
    if (elWeek) elWeek.textContent = formatCurrency(weeklyProfit);
    if (elMonth) elMonth.textContent = formatCurrency(monthlyProfit);
    if (elItems) elItems.textContent = itemsSoldToday;

    if (elLowStockList) {
        elLowStockList.innerHTML = '';
        if (lowStock.length === 0) {
            elLowStockList.innerHTML = '<p class="mb-0 text-muted">No low stock items</p>';
        } else {
            lowStock.forEach(p => {
                const div = document.createElement('div');
                div.className = 'alert-item low';
                div.innerHTML = `<div>${p.name} <small class="text-muted">(${p.quantity} left)</small></div><div><button class="btn btn-sm btn-outline-primary" onclick="openEditStock('${p.id}')">Edit</button></div>`;
                elLowStockList.appendChild(div);
            });
        }
    }

    // Best selling small display
    const bestEl = document.getElementById('best-selling');
    if (bestEl) bestEl.textContent = bestSelling ? `${bestSelling.name} (${bestQty})` : 'N/A';

    updateCharts();
}

function renderStockTable() {
    const tbody = document.getElementById('stock-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    if (products.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No stock items</td></tr>';
        return;
    }
    products.slice().sort((a,b)=>a.name.localeCompare(b.name)).forEach(p => {
        const tr = document.createElement('tr');
        const lowClass = p.quantity <= 3 ? 'table-danger' : '';
        tr.className = lowClass;
        tr.innerHTML = `
            <td>${p.name}</td>
            <td>${p.category || '-'}</td>
            <td class="text-end">${formatCurrency(p.cost || 0)}</td>
            <td class="text-end">${formatCurrency(p.price || 0)}</td>
            <td class="text-end">${p.quantity}</td>
            <td class="text-end">${formatCurrency((p.price || 0) * p.quantity)}</td>
            <td class="text-nowrap">
                <button class="btn btn-sm btn-outline-primary me-1" onclick="openEditStock('${p.id}')"><i class="bi bi-pencil"></i></button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteStock('${p.id}')"><i class="bi bi-trash"></i></button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderSalesTable(filtered = null) {
    const tbody = document.getElementById('sales-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    const list = filtered || sales.slice().sort((a,b)=>new Date(b.date)-new Date(a.date));
    if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No sales recorded</td></tr>';
        return;
    }
    list.forEach(s => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${formatDatePretty(s.date)}</td>
            <td>${s.productName}</td>
            <td class="text-end">${s.quantity}</td>
            <td class="text-end">${formatCurrency(s.price)}</td>
            <td class="text-end">${formatCurrency(s.total)}</td>
            <td class="text-end">${formatCurrency(s.profit)}</td>
            <td class="text-nowrap">
                <button class="btn btn-sm btn-outline-primary me-1" onclick="openEditSale('${s.id}')"><i class="bi bi-pencil"></i></button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteSale('${s.id}')"><i class="bi bi-trash"></i></button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderExpensesTable(filtered = null) {
    const tbody = document.getElementById('expenses-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    const list = filtered || expenses.slice().sort((a,b)=>new Date(b.date)-new Date(a.date));
    if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">No expenses recorded</td></tr>';
        return;
    }
    list.forEach(e => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${formatDatePretty(e.date)}</td>
            <td>${e.description}</td>
            <td>${e.category || '-'}</td>
            <td class="text-end">${formatCurrency(e.amount)}</td>
            <td class="text-nowrap">
                <button class="btn btn-sm btn-outline-primary me-1" onclick="openEditExpense('${e.id}')"><i class="bi bi-pencil"></i></button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteExpense('${e.id}')"><i class="bi bi-trash"></i></button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderLedgerTable(filtered = null) {
    const tbody = document.getElementById('ledger-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    const list = filtered || ledger.slice().sort((a,b)=>new Date(b.date)-new Date(a.date));
    if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">No ledger entries</td></tr>';
        return;
    }
    list.forEach(entry => {
        const tr = document.createElement('tr');
        const amountClass = (entry.amount >= 0) ? 'text-success' : 'text-danger';
        tr.innerHTML = `
            <td>${formatDatePretty(entry.date)}</td>
            <td>${entry.type}</td>
            <td>${entry.description}</td>
            <td class="text-end ${amountClass}">${formatCurrency(Math.abs(entry.amount))}</td>
            <td class="text-end">${formatCurrency(entry.balance)}</td>
        `;
        tbody.appendChild(tr);
    });
    const totalEl = document.getElementById('ledger-total');
    if (totalEl) totalEl.textContent = formatCurrency(ledger.length ? ledger[ledger.length-1].balance : 0);
}

// Charts
function updateCharts() {
    // Sales chart - last 30 days
    const days = 30;
    const labels = [];
    const salesData = [];
    for (let i = days - 1; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        labels.push(d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
        salesData.push(0);
    }
    const start = new Date();
    start.setDate(start.getDate() - (days - 1));
    sales.forEach(s => {
        const sDate = new Date(s.date);
        if (sDate >= start) {
            const idx = Math.floor((sDate - start) / (1000 * 60 * 60 * 24));
            if (idx >= 0 && idx < days) salesData[idx] += s.total;
        }
    });
    const salesCtx = document.getElementById('salesChart');
    if (salesCtx) {
        if (salesChart) salesChart.destroy();
        salesChart = new Chart(salesCtx.getContext('2d'), {
            type: 'line',
            data: { labels, datasets: [{ label: 'Sales', data: salesData, borderColor: '#0d6efd', backgroundColor: 'rgba(13,110,253,0.08)', fill: true }] },
            options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
        });
    }

    // Profit chart - last 6 months
    const months = 6;
    const mlabels = [];
    const profitData = [];
    for (let i = months - 1; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        mlabels.push(d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }));
        profitData.push(0);
    }
    const monthStart = new Date();
    monthStart.setMonth(monthStart.getMonth() - (months - 1));
    monthStart.setDate(1);
    sales.forEach(s => {
        const d = new Date(s.date);
        if (d >= monthStart) {
            const key = d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
            const idx = mlabels.indexOf(key);
            if (idx >= 0) profitData[idx] += s.profit || 0;
        }
    });
    expenses.forEach(e => {
        const d = new Date(e.date);
        if (d >= monthStart) {
            const key = d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
            const idx = mlabels.indexOf(key);
            if (idx >= 0) profitData[idx] -= e.amount || 0;
        }
    });
    const profitCtx = document.getElementById('profitChart');
    if (profitCtx) {
        if (profitChart) profitChart.destroy();
        profitChart = new Chart(profitCtx.getContext('2d'), {
            type: 'bar',
            data: { labels: mlabels, datasets: [{ label: 'Profit', data: profitData, backgroundColor: profitData.map(v => v >= 0 ? 'rgba(25,135,84,0.8)' : 'rgba(220,53,69,0.8)') }] },
            options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: false } } }
        });
    }
}

// Utilities for opening edit forms (simple inline edit using form fields on pages)
function openEditStock(id) {
    const p = products.find(x => x.id === id);
    if (!p) return;
    // Fill stock form
    document.getElementById('edit-stock-id').value = p.id;
    document.getElementById('stock-name').value = p.name;
    document.getElementById('stock-category').value = p.category;
    document.getElementById('stock-buying-price').value = p.cost || '';
    document.getElementById('stock-selling-price').value = p.price || '';
    document.getElementById('stock-quantity').value = p.quantity || 0;
    document.getElementById('stock-date').value = formatDateInput(p.updatedAt || p.createdAt);
    // Scroll into view
    document.getElementById('stock').scrollIntoView({ behavior: 'smooth' });
}

function deleteStock(id) {
    if (!confirm('Delete this product?')) return;
    // Prevent deletion if there are sales referencing it
    if (sales.some(s => s.productId === id)) { showToast('Cannot delete product with existing sales', 'danger'); return; }
    products = products.filter(p => p.id !== id);
    saveToLocalStorage();
    renderAll();
}

function openEditSale(id) {
    const s = sales.find(x => x.id === id);
    if (!s) return;
    document.getElementById('sale-product').value = s.productId;
    document.getElementById('sale-quantity').value = s.quantity;
    document.getElementById('sale-date').value = formatDateInput(s.date);
    document.getElementById('sale-price').value = s.price;
    document.getElementById('sale-total').value = s.total.toFixed(2);
    document.getElementById('sale-profit').value = s.profit.toFixed(2);
    document.getElementById('sale-form').dataset.editId = s.id;
    document.getElementById('sales').scrollIntoView({ behavior: 'smooth' });
}

function deleteSale(id) {
    if (!confirm('Delete this sale?')) return;
    const idx = sales.findIndex(s => s.id === id);
    if (idx === -1) return;
    const sale = sales[idx];
    // restore quantity
    const p = products.find(pp => pp.id === sale.productId);
    if (p) p.quantity += sale.quantity;
    // remove sale
    sales.splice(idx,1);
    // remove ledger entry for that sale by referenceId or by matching amount/date as fallback
    ledger = ledger.filter(l => !(l.type === 'sale' && (l.referenceId === sale.id || (Math.abs(l.amount - sale.total) < 0.001 && new Date(l.date).toDateString() === new Date(sale.date).toDateString()))));
    recalcLedgerBalances();
    saveToLocalStorage();
    renderAll();
}

function openEditExpense(id) {
    const e = expenses.find(x => x.id === id);
    if (!e) return;
    document.getElementById('edit-expense-id').value = e.id;
    document.getElementById('expense-description').value = e.description;
    document.getElementById('expense-amount').value = e.amount;
    document.getElementById('expense-date').value = formatDateInput(e.date);
    document.getElementById('expense-category').value = e.category || '';
    document.getElementById('expenses').scrollIntoView({ behavior: 'smooth' });
}

function deleteExpense(id) {
    if (!confirm('Delete this expense?')) return;
    const idx = expenses.findIndex(e => e.id === id);
    if (idx === -1) return;
    const exp = expenses[idx];
    expenses.splice(idx,1);
    // remove ledger matching by referenceId or by negative amount & date
    ledger = ledger.filter(l => !(l.type === 'expense' && (l.referenceId === exp.id || (Math.abs(l.amount + exp.amount) < 0.001 && new Date(l.date).toDateString() === new Date(exp.date).toDateString()))));
    recalcLedgerBalances();
    saveToLocalStorage();
    renderAll();
}

// Filters and search
function setupFilters() {
    // Sales product dropdown
    const saleProduct = document.getElementById('sale-product');
    if (saleProduct) {
        saleProduct.innerHTML = '<option value="">Select a product</option>' + products.map(p => `<option value="${p.id}" data-price="${p.price}" data-cost="${p.cost}">${p.name} (${p.quantity})</option>`).join('');
        saleProduct.addEventListener('change', () => {
            const opt = saleProduct.selectedOptions[0];
            const price = opt ? opt.dataset.price : 0;
            const cost = opt ? opt.dataset.cost : 0;
            document.getElementById('sale-price').value = price || '';
            const qty = Number(document.getElementById('sale-quantity').value) || 0;
            document.getElementById('sale-total').value = (qty * (price || 0)).toFixed(2);
            document.getElementById('sale-profit').value = ((price - cost) * qty).toFixed(2);
        });
    }

    const saleQty = document.getElementById('sale-quantity');
    if (saleQty) saleQty.addEventListener('input', () => {
        const price = Number(document.getElementById('sale-price').value) || 0;
        const cost = Number(document.getElementById('sale-product').selectedOptions[0]?.dataset.cost) || 0;
        const qty = Number(saleQty.value) || 0;
        document.getElementById('sale-total').value = (price * qty).toFixed(2);
        document.getElementById('sale-profit').value = ((price - cost) * qty).toFixed(2);
    });

    const salePrice = document.getElementById('sale-price');
    if (salePrice) salePrice.addEventListener('input', () => {
        const price = Number(salePrice.value) || 0;
        const cost = Number(document.getElementById('sale-product').selectedOptions[0]?.dataset.cost) || 0;
        const qty = Number(document.getElementById('sale-quantity').value) || 0;
        document.getElementById('sale-total').value = (price * qty).toFixed(2);
        document.getElementById('sale-profit').value = ((price - cost) * qty).toFixed(2);
    });

    // Search inputs
    const saleSearch = document.getElementById('sale-search');
    if (saleSearch) saleSearch.addEventListener('input', () => {
        const q = saleSearch.value.toLowerCase();
        const filtered = sales.filter(s => s.productName.toLowerCase().includes(q) || (s.date && s.date.includes(q)) );
        renderSalesTable(filtered);
    });

    const stockSearch = document.getElementById('stock-search');
    if (stockSearch) stockSearch.addEventListener('input', () => {
        const q = stockSearch.value.toLowerCase();
        const filtered = products.filter(p => p.name.toLowerCase().includes(q) || (p.category && p.category.toLowerCase().includes(q)));
        // render filtered
        const tbody = document.getElementById('stock-table-body');
        tbody.innerHTML = '';
        if (filtered.length === 0) { tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">No matching products</td></tr>'; return; }
        filtered.forEach(p => {
            const tr = document.createElement('tr');
            const lowClass = p.quantity <= 3 ? 'table-danger' : '';
            tr.className = lowClass;
            tr.innerHTML = `
                <td>${p.name}</td>
                <td>${p.category || '-'}</td>
                <td class="text-end">${formatCurrency(p.cost || 0)}</td>
                <td class="text-end">${formatCurrency(p.price || 0)}</td>
                <td class="text-end">${p.quantity}</td>
                <td class="text-end">${formatCurrency((p.price||0)*p.quantity)}</td>
                <td class="text-nowrap">
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="openEditStock('${p.id}')"><i class=\"bi bi-pencil\"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteStock('${p.id}')"><i class=\"bi bi-trash\"></i></button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    });

    const expenseSearch = document.getElementById('expense-search');
    if (expenseSearch) expenseSearch.addEventListener('input', () => {
        const q = expenseSearch.value.toLowerCase();
        const filtered = expenses.filter(e => e.description.toLowerCase().includes(q));
        renderExpensesTable(filtered);
    });

    // Date filters
    const filterSalesBtn = document.getElementById('filter-sales');
    if (filterSalesBtn) filterSalesBtn.addEventListener('click', () => {
        const from = document.getElementById('sale-start-date').value;
        const to = document.getElementById('sale-end-date').value;
        const filtered = sales.filter(s => {
            const d = new Date(s.date);
            if (from && d < new Date(from)) return false;
            if (to) {
                const t = new Date(to);
                t.setDate(t.getDate()+1);
                if (d >= t) return false;
            }
            return true;
        });
        renderSalesTable(filtered);
    });
    const resetSalesBtn = document.getElementById('reset-sales-filter');
    if (resetSalesBtn) resetSalesBtn.addEventListener('click', () => { document.getElementById('sale-start-date').value=''; document.getElementById('sale-end-date').value=''; renderSalesTable(); });

    const filterExpensesBtn = document.getElementById('filter-expenses');
    if (filterExpensesBtn) filterExpensesBtn.addEventListener('click', () => {
        const from = document.getElementById('expense-start-date').value;
        const to = document.getElementById('expense-end-date').value;
        const filtered = expenses.filter(e => {
            const d = new Date(e.date);
            if (from && d < new Date(from)) return false;
            if (to) { const t = new Date(to); t.setDate(t.getDate()+1); if (d >= t) return false; }
            return true;
        });
        renderExpensesTable(filtered);
    });
    const resetExpensesBtn = document.getElementById('reset-expenses-filter');
    if (resetExpensesBtn) resetExpensesBtn.addEventListener('click', () => { document.getElementById('expense-start-date').value=''; document.getElementById('expense-end-date').value=''; renderExpensesTable(); });

    const filterLedgerBtn = document.getElementById('filter-ledger');
    if (filterLedgerBtn) filterLedgerBtn.addEventListener('click', () => {
        const from = document.getElementById('ledger-start-date').value;
        const to = document.getElementById('ledger-end-date').value;
        const filtered = ledger.filter(l => {
            const d = new Date(l.date);
            if (from && d < new Date(from)) return false;
            if (to) { const t = new Date(to); t.setDate(t.getDate()+1); if (d >= t) return false; }
            return true;
        });
        renderLedgerTable(filtered);
    });
    const resetLedgerBtn = document.getElementById('reset-ledger-filter');
    if (resetLedgerBtn) resetLedgerBtn.addEventListener('click', () => { document.getElementById('ledger-start-date').value=''; document.getElementById('ledger-end-date').value=''; renderLedgerTable(); });
}

// Exports
function exportAllJSON() {
    const data = { products, sales, expenses, ledger, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `finance-export-${new Date().toISOString().split('T')[0]}.json`; a.click(); URL.revokeObjectURL(url);
    showToast('Exported JSON');
}

function importJSON(file) {
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const data = JSON.parse(reader.result);
            if (!data.products || !data.sales || !data.expenses || !data.ledger) throw new Error('Invalid file');
            if (!confirm('Import will replace current data. Continue?')) return;
            products = data.products; sales = data.sales; expenses = data.expenses; ledger = data.ledger;
            recalcLedgerBalances(); saveToLocalStorage(); renderAll(); showToast('Data imported', 'success');
        } catch (err) { showToast('Invalid import file', 'danger'); }
    };
    reader.readAsText(file);
}

function exportCSV(type) {
    let rows = [];
    if (type === 'sales') {
        rows = sales.map(s => ({ Date: formatDatePretty(s.date), Product: s.productName, Quantity: s.quantity, Price: s.price, Total: s.total }));
    } else if (type === 'stock') {
        rows = products.map(p => ({ Name: p.name, Category: p.category, Quantity: p.quantity, Price: p.price, Cost: p.cost }));
    } else if (type === 'expenses') {
        rows = expenses.map(e => ({ Date: formatDatePretty(e.date), Description: e.description, Category: e.category, Amount: e.amount }));
    } else if (type === 'ledger') {
        rows = ledger.map(l => ({ Date: formatDatePretty(l.date), Type: l.type, Description: l.description, Amount: l.amount, Balance: l.balance }));
    }
    if (rows.length === 0) { showToast('No data to export', 'warning'); return; }
    const keys = Object.keys(rows[0]);
    const csv = [keys.join(',')].concat(rows.map(r => keys.map(k => '"' + String(r[k] ?? '').replace(/"/g,'""') + '"').join(','))).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `${type}-${new Date().toISOString().split('T')[0]}.csv`; a.click(); URL.revokeObjectURL(url); showToast('CSV exported', 'success');
}

function exportLedgerPDF() {
    if (typeof jspdf === 'undefined' && typeof window.jspdf === 'undefined') { showToast('PDF library not loaded', 'danger'); return; }
    const { jsPDF } = window.jspdf || jspdf;
    const doc = new jsPDF();
    doc.setFontSize(14); doc.text('Ledger', 14, 20);
    const headers = [['Date','Type','Description','Amount','Balance']];
    const body = ledger.slice().sort((a,b)=>new Date(a.date)-new Date(b.date)).map(l => [formatDatePretty(l.date), l.type, l.description, formatCurrency(l.amount), formatCurrency(l.balance)]);
    // auto-table is not available; create simple rows
    let y = 30;
    headers[0].forEach((h,i)=> { doc.text(String(h), 14 + i*36, y); });
    y += 6;
    body.forEach(r => {
        if (y > 280) { doc.addPage(); y = 20; }
        r.forEach((c,i)=> { doc.text(String(c), 14 + i*36, y); });
        y += 6;
    });
    doc.save(`ledger-${new Date().toISOString().split('T')[0]}.pdf`);
    showToast('PDF exported', 'success');
}

// Reset all data
function resetAll() {
    if (!confirm('Reset all data?')) return;
    products = []; sales = []; expenses = []; ledger = [];
    saveToLocalStorage(); renderAll(); showToast('All data reset', 'success');
}

// Wiring UI
function bindUI() {
    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
            const tab = btn.dataset.tab;
            const el = document.getElementById(tab);
            if (el) el.classList.add('active');
            localStorage.setItem('ft-active-tab', tab);
        });
    });
    // Restore active tab
    const savedTab = localStorage.getItem('ft-active-tab') || 'dashboard';
    const savedBtn = document.querySelector(`.tab-btn[data-tab="${savedTab}"]`);
    if (savedBtn) savedBtn.classList.add('active');
    const savedEl = document.getElementById(savedTab);
    if (savedEl) savedEl.classList.add('active');

    // Dark mode toggle
    const themeIcon = document.getElementById('theme-icon');
    const themeToggleBtn = document.querySelector('.theme-toggle');
    const applyTheme = (dark) => {
        if (dark) {
            document.documentElement.setAttribute('data-theme', 'dark');
            if (themeIcon) themeIcon.className = 'bi bi-sun-fill';
        } else {
            document.documentElement.removeAttribute('data-theme');
            if (themeIcon) themeIcon.className = 'bi bi-moon-fill';
        }
        localStorage.setItem('ft-dark', dark ? '1' : '0');
    };

    // Toggle handler that reads current state and flips it
    const toggleTheme = () => {
        const isDark = localStorage.getItem('ft-dark') === '1';
        applyTheme(!isDark);
    };

    // Attach click to both the icon and the surrounding toggle area
    if (themeIcon) themeIcon.addEventListener('click', toggleTheme);
    if (themeToggleBtn) themeToggleBtn.addEventListener('click', toggleTheme);

    // Apply saved preference on load
    if (localStorage.getItem('ft-dark') === '1') applyTheme(true);

    // Stock form
    const stockForm = document.getElementById('stock-form');
    if (stockForm) stockForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('edit-stock-id').value || null;
        const name = document.getElementById('stock-name').value.trim();
        const category = document.getElementById('stock-category').value.trim();
        const buy = document.getElementById('stock-buying-price').value;
        const sell = document.getElementById('stock-selling-price').value;
        const qty = document.getElementById('stock-quantity').value;
        const date = document.getElementById('stock-date').value;
        addProduct({ id, name, category, buyingPrice: buy, sellingPrice: sell, quantity: qty, date });
        stockForm.reset(); document.getElementById('edit-stock-id').value = '';
    });
    document.getElementById('cancel-edit')?.addEventListener('click', () => { document.getElementById('stock-form').reset(); document.getElementById('edit-stock-id').value = ''; });

    // Sale form
    const saleForm = document.getElementById('sale-form');
    if (saleForm) saleForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const editId = saleForm.dataset.editId || '';
        const productId = document.getElementById('sale-product').value;
        const qty = document.getElementById('sale-quantity').value;
        const date = document.getElementById('sale-date').value || new Date().toISOString();
        const price = document.getElementById('sale-price').value;
        if (editId) {
            const oldIdx = sales.findIndex(s => s.id === editId);
            if (oldIdx !== -1) {
                const old = sales[oldIdx];
                const pold = products.find(pp => pp.id === old.productId);
                if (pold) pold.quantity += old.quantity;
                sales.splice(oldIdx, 1);
                // remove corresponding ledger entries that match amount & date
                ledger = ledger.filter(l => !(l.type === 'sale' && Math.abs(l.amount - old.total) < 0.001 && new Date(l.date).toDateString() === new Date(old.date).toDateString()));
                recalcLedgerBalances();
            }
        }
        const ok = recordSale({ productId, quantity: qty, date, sellingPrice: price });
        if (ok) { saleForm.reset(); delete saleForm.dataset.editId; }
    });

    // Expense form
    const expenseForm = document.getElementById('expense-form');
    if (expenseForm) expenseForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('edit-expense-id').value || null;
        const desc = document.getElementById('expense-description').value.trim();
        const amount = document.getElementById('expense-amount').value;
        const date = document.getElementById('expense-date').value || new Date().toISOString();
        const category = document.getElementById('expense-category').value;
        if (id) {
            const ex = expenses.find(x => x.id === id);
            if (ex) {
                ex.description = desc; ex.amount = Number(amount); ex.date = date; ex.category = category;
                // rebuild ledger expense entries
                ledger = ledger.filter(l => l.type !== 'expense');
                expenses.forEach(exp => { ledger.push({ id: uid(), type: 'expense', description: `Expense: ${exp.description}`, amount: -exp.amount, date: exp.date, balance: 0 }); });
                recalcLedgerBalances();
            }
        } else {
            addExpense({ description: desc, amount, date, category });
        }
        expenseForm.reset(); document.getElementById('edit-expense-id').value = '';
    });
    document.getElementById('cancel-expense-edit')?.addEventListener('click', () => { document.getElementById('expense-form').reset(); document.getElementById('edit-expense-id').value = ''; });

    // Exports and imports
    document.getElementById('export-data')?.addEventListener('click', exportAllJSON);
    document.getElementById('import-data')?.addEventListener('click', () => { document.getElementById('file-input').click(); });
    document.getElementById('file-input')?.addEventListener('change', (e) => { if (e.target.files[0]) importJSON(e.target.files[0]); e.target.value = ''; });
    document.getElementById('reset-data')?.addEventListener('click', resetAll);

    // CSV/PDF buttons if present
    document.getElementById('export-stock')?.addEventListener('click', () => exportCSV('stock'));
    document.getElementById('export-ledger-csv')?.addEventListener('click', () => exportCSV('ledger'));
    document.getElementById('export-ledger-pdf')?.addEventListener('click', exportLedgerPDF);

    // Setup various filters and dynamic dropdowns
    setupFilters();

    // Global header interactions (added polish)
    const globalSearch = document.getElementById('global-search');
    if (globalSearch) {
        globalSearch.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
                const q = globalSearch.value.trim().toLowerCase();
                if (!q) return;
                const prod = products.find(p => p.name.toLowerCase().includes(q));
                if (prod) {
                    document.querySelector('.tab-btn[data-tab="stock"]').click();
                    const ss = document.getElementById('stock-search'); if (ss) { ss.value = prod.name; ss.dispatchEvent(new Event('input')); }
                    showToast(`Found product "${prod.name}"`, 'success');
                    return;
                }
                const sale = sales.find(s => s.productName.toLowerCase().includes(q));
                if (sale) {
                    document.querySelector('.tab-btn[data-tab="sales"]').click();
                    const ss = document.getElementById('sale-search'); if (ss) { ss.value = sale.productName; ss.dispatchEvent(new Event('input')); }
                    showToast(`Found sale for "${sale.productName}"`, 'success');
                    return;
                }
                const ex = expenses.find(e => e.description.toLowerCase().includes(q));
                if (ex) {
                    document.querySelector('.tab-btn[data-tab="expenses"]').click();
                    const ss = document.getElementById('expense-search'); if (ss) { ss.value = ex.description; ss.dispatchEvent(new Event('input')); }
                    showToast(`Found expense "${ex.description}"`, 'success');
                    return;
                }
                showToast('No matches found', 'warning');
            }
        });
    }

    // Quick add button opens stock tab and focuses name
    document.getElementById('quick-add')?.addEventListener('click', () => {
        document.querySelector('.tab-btn[data-tab="stock"]').click();
        setTimeout(() => { document.getElementById('stock-name')?.focus(); }, 200);
    });

    // Top-level import shortcut
    document.getElementById('import-data-top')?.addEventListener('click', () => { document.getElementById('file-input')?.click(); });

    // Initialize Bootstrap tooltips if available
    try {
        if (typeof bootstrap !== 'undefined' && bootstrap.Tooltip) {
            document.querySelectorAll('[data-bs-toggle="tooltip"]').forEach(el => new bootstrap.Tooltip(el));
        }
    } catch (e) { /* ignore */ }
}

// Expose some functions to global for inline onclick in generated HTML
window.openEditStock = openEditStock;
window.deleteStock = deleteStock;
window.openEditSale = openEditSale;
window.deleteSale = deleteSale;
window.openEditExpense = openEditExpense;
window.deleteExpense = deleteExpense;
window.exportToCSV = exportCSV;
window.exportLedgerPDF = exportLedgerPDF;
window.addProduct = addProduct;
window.recordSale = recordSale;
window.addExpense = addExpense;