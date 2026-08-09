import React, { useState } from 'react';
import { Search, MapPin, Hash, Key, Play, AlertCircle, Inbox, ExternalLink, Phone, Star, Download, Map, Briefcase, Filter } from 'lucide-react';
import './index.css';

// Type definitions
interface Lead {
  title?: string;
  website?: string;
  phone?: string;
  phoneUnformatted?: string;
  address?: string;
  categoryName?: string;
  url?: string;
  totalScore?: number;
  reviewsCount?: number;
  email?: string;
  emails?: string[];
  
  // Apollo Alternative fields
  first_name?: string;
  last_name?: string;
  company?: string;
  company_name?: string;
  job_title?: string;
  linkedin_url?: string;
  personal_email?: string;
}

function App() {
  // Scraper Type
  const [scraperType, setScraperType] = useState<'google-maps' | 'apollo'>('google-maps');

  // Form State
  const [apiKey, setApiKey] = useState('');
  const [query, setQuery] = useState('Restaurant');
  const [location, setLocation] = useState('New York, NY');
  const [maxLeads, setMaxLeads] = useState(10);

  // Advanced Apollo Filters
  const [seniority, setSeniority] = useState('');
  const [employeeRange, setEmployeeRange] = useState('');

  // Execution State
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);

  // Helpers
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const exportToCSV = () => {
    if (leads.length === 0) return;
    const headers = ['Name/Business', 'Title/Category', 'Rating', 'Reviews Count', 'Phone', 'Website/LinkedIn', 'Emails', 'Address'];
    const csvRows = [headers.join(',')];
    
    for (const lead of leads) {
      const emailStr = lead.email || lead.personal_email || (lead.emails && lead.emails.length > 0 ? lead.emails.join('; ') : '');
      const name = lead.title || lead.company || lead.company_name || (lead.first_name ? `${lead.first_name} ${lead.last_name || ''}` : '');
      const category = lead.categoryName || lead.job_title || '';
      const website = lead.website || lead.linkedin_url || lead.url || '';

      const row = [
        `"${name.replace(/"/g, '""')}"`,
        `"${category.replace(/"/g, '""')}"`,
        lead.totalScore || '',
        lead.reviewsCount || 0,
        `"${(lead.phone || '').replace(/"/g, '""')}"`,
        `"${website.replace(/"/g, '""')}"`,
        `"${emailStr.replace(/"/g, '""')}"`,
        `"${(lead.address || '').replace(/"/g, '""')}"`
      ];
      csvRows.push(row.join(','));
    }
    
    const csvData = csvRows.join('\n');
    const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('hidden', '');
    a.setAttribute('href', url);
    a.setAttribute('download', 'leads.csv');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleGenerateLeads = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey || !query || !location) {
      setError('Please fill out all required fields.');
      return;
    }

    setError(null);
    setIsLoading(true);
    setLeads([]);
    setStatusMessage('Starting Apify Actor...');

    try {
      // 1. Determine Actor Endpoint & Body based on type
      let actorId = 'compass~crawler-google-places';
      let requestBody: any = {
        searchStringsArray: [query],
        locationQuery: location,
        maxCrawledPlacesPerSearch: Number(maxLeads),
        maximumLeadsEnrichmentRecords: Number(maxLeads),
        scrapeCompanyContacts: true,
        language: 'en',
      };

      if (scraperType === 'apollo') {
        actorId = 'code_crafter~leads-finder';
        requestBody = {
          jobTitles: [query],
          locations: [location],
          max_result: Number(maxLeads),
          fetch_count: Number(maxLeads)
        };

        // Add advanced filters if selected
        if (seniority) {
          requestBody.seniority_level = [seniority];
        }
        if (employeeRange) {
          requestBody.companyEmployeeRanges = [employeeRange];
        }
      }

      // 2. Start the Actor Run
      const startRes = await fetch(
        `https://api.apify.com/v2/acts/${actorId}/runs?token=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        }
      );

      if (!startRes.ok) {
        const errorData = await startRes.json().catch(() => ({}));
        throw new Error(errorData.error?.message || 'Failed to start the Apify actor. Check your API token.');
      }

      const startData = await startRes.json();
      const runId = startData.data.id;
      const defaultDatasetId = startData.data.defaultDatasetId;

      setStatusMessage('Scraping in progress... This may take a minute or two.');

      // 3. Poll for Status
      let runStatus = startData.data.status;
      while (runStatus === 'READY' || runStatus === 'RUNNING') {
        await sleep(5000); // Poll every 5 seconds
        
        const statusRes = await fetch(
          `https://api.apify.com/v2/acts/${actorId}/runs/${runId}?token=${apiKey}`
        );
        
        if (statusRes.ok) {
          const statusData = await statusRes.json();
          runStatus = statusData.data.status;
          
          if (runStatus === 'FAILED' || runStatus === 'ABORTED' || runStatus === 'TIMED-OUT') {
            throw new Error(`The scraping run ended with status: ${runStatus}`);
          }
        } else {
          console.warn('Failed to fetch run status, retrying...');
        }
      }

      setStatusMessage('Run completed! Fetching leads data...');

      // 4. Fetch Dataset Items
      const itemsRes = await fetch(
        `https://api.apify.com/v2/datasets/${defaultDatasetId}/items?token=${apiKey}`
      );
      
      if (!itemsRes.ok) {
        throw new Error('Failed to fetch the resulting dataset.');
      }

      const itemsData = await itemsRes.json();
      setLeads(itemsData);
      setStatusMessage('');
      
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred.');
      setStatusMessage('');
    } finally {
      setIsLoading(false);
    }
  };

  const costPerLead = scraperType === 'apollo' ? 0.0015 : 0.005; 
  const costSummaryLabel = scraperType === 'apollo' ? '*Based on $1.5 per 1000 leads' : '*Based on approx $5 per 1000 leads';

  return (
    <div className="app-container">
      <header className="header">
        <h1>LeadFlow Pro</h1>
        <p>Automated Lead Generation powered by Apify</p>
      </header>

      <main>
        {/* Scraper Selector */}
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '2rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setScraperType('google-maps')}
            style={{
              padding: '1rem 2rem',
              borderRadius: 'var(--radius-lg)',
              border: `2px solid ${scraperType === 'google-maps' ? 'var(--accent-primary)' : 'var(--border-color)'}`,
              background: scraperType === 'google-maps' ? 'rgba(99, 102, 241, 0.1)' : 'var(--bg-glass)',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              fontSize: '1rem',
              fontWeight: 600,
              transition: 'var(--transition)'
            }}
          >
            <Map size={20} color={scraperType === 'google-maps' ? 'var(--accent-primary)' : 'var(--text-muted)'} />
            Google Maps Scraper
          </button>
          
          <button
            type="button"
            onClick={() => setScraperType('apollo')}
            style={{
              padding: '1rem 2rem',
              borderRadius: 'var(--radius-lg)',
              border: `2px solid ${scraperType === 'apollo' ? 'var(--accent-primary)' : 'var(--border-color)'}`,
              background: scraperType === 'apollo' ? 'rgba(99, 102, 241, 0.1)' : 'var(--bg-glass)',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              fontSize: '1rem',
              fontWeight: 600,
              transition: 'var(--transition)'
            }}
          >
            <Briefcase size={20} color={scraperType === 'apollo' ? 'var(--accent-primary)' : 'var(--text-muted)'} />
            <div style={{ textAlign: 'left' }}>
              <div>✨ Leads Finder</div>
              <div style={{ fontSize: '0.75rem', color: scraperType === 'apollo' ? 'var(--accent-primary)' : 'var(--text-muted)', fontWeight: 400 }}>
                $1.5/1k leads with Emails [Apollo Alt]
              </div>
            </div>
          </button>
        </div>

        {/* Configuration Card */}
        <section className="glass-card">
          <form onSubmit={handleGenerateLeads}>
            <div className="form-grid">
              <div className="form-group">
                <label>Apify API Token</label>
                <div style={{ position: 'relative' }}>
                  <Key size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-muted)' }} />
                  <input
                    type="password"
                    className="input-field"
                    style={{ paddingLeft: '2.5rem', width: '100%' }}
                    placeholder="apify_api_..."
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>{scraperType === 'apollo' ? 'Job Title / Keyword' : 'Search Keyword'}</label>
                <div style={{ position: 'relative' }}>
                  <Search size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    className="input-field"
                    style={{ paddingLeft: '2.5rem', width: '100%' }}
                    placeholder={scraperType === 'apollo' ? "e.g. Marketing Director" : "e.g. Plumbers"}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Location</label>
                <div style={{ position: 'relative' }}>
                  <MapPin size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    className="input-field"
                    style={{ paddingLeft: '2.5rem', width: '100%' }}
                    placeholder={scraperType === 'apollo' ? "e.g. United States" : "e.g. Austin, TX"}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Max Leads</label>
                <div style={{ position: 'relative' }}>
                  <Hash size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-muted)' }} />
                  <input
                    type="number"
                    min="1"
                    max="50000"
                    className="input-field"
                    style={{ paddingLeft: '2.5rem', width: '100%' }}
                    value={maxLeads}
                    onChange={(e) => setMaxLeads(Number(e.target.value))}
                    required
                  />
                </div>
              </div>
            </div>

            {/* Advanced Filters (Apollo Only) */}
            {scraperType === 'apollo' && (
              <div style={{ 
                marginTop: '1.5rem', 
                padding: '1.5rem', 
                background: 'rgba(99, 102, 241, 0.05)', 
                border: '1px solid rgba(99, 102, 241, 0.2)',
                borderRadius: 'var(--radius-md)' 
              }}>
                <h3 style={{ fontSize: '1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--accent-primary)' }}>
                  <Filter size={18} />
                  Advanced Apollo Filters
                </h3>
                <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
                  <div className="form-group">
                    <label>Seniority Level</label>
                    <select 
                      className="input-field" 
                      style={{ width: '100%' }}
                      value={seniority}
                      onChange={(e) => setSeniority(e.target.value)}
                    >
                      <option value="">Any Seniority</option>
                      <option value="Founder">Founder</option>
                      <option value="C-Level">C-Level</option>
                      <option value="VP">VP</option>
                      <option value="Director">Director</option>
                      <option value="Manager">Manager</option>
                      <option value="Senior">Senior</option>
                      <option value="Entry">Entry</option>
                    </select>
                  </div>
                  
                  <div className="form-group">
                    <label>Company Size</label>
                    <select 
                      className="input-field" 
                      style={{ width: '100%' }}
                      value={employeeRange}
                      onChange={(e) => setEmployeeRange(e.target.value)}
                    >
                      <option value="">Any Size</option>
                      <option value="1,10">1-10 employees</option>
                      <option value="11,50">11-50 employees</option>
                      <option value="51,200">51-200 employees</option>
                      <option value="201,500">201-500 employees</option>
                      <option value="501,1000">501-1000 employees</option>
                      <option value="1001,5000">1001-5000 employees</option>
                      <option value="5001,10000">5001-10000 employees</option>
                      <option value="10001">10001+ employees</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div style={{ marginTop: '1.5rem', marginBottom: '1.5rem', padding: '1rem', background: 'rgba(255,255,255,0.05)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Estimated Cost</strong>
                <span style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--success)' }}>
                  ${(maxLeads * costPerLead).toFixed(2)}
                </span>
              </div>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{costSummaryLabel}</span>
            </div>

            {error && (
              <div className="error-message">
                <AlertCircle size={20} />
                <span>{error}</span>
              </div>
            )}

            <button type="submit" className="btn-primary" disabled={isLoading}>
              {isLoading ? (
                <>
                  <div className="spinner"></div>
                  {statusMessage || 'Processing...'}
                </>
              ) : (
                <>
                  <Play size={20} />
                  Generate Leads
                </>
              )}
            </button>
          </form>
        </section>

        {/* Results Section */}
        {leads.length > 0 && (
          <section className="results-section glass-card">
            <div className="results-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <h2>Generated Leads</h2>
                <span className="status-badge">{leads.length} Found</span>
              </div>
              <button type="button" onClick={exportToCSV} className="btn-primary" style={{ width: 'auto', padding: '0.5rem 1rem', fontSize: '0.9rem', background: 'rgba(255,255,255,0.1)' }}>
                <Download size={16} /> Export CSV
              </button>
            </div>

            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>{scraperType === 'apollo' ? 'Contact / Company' : 'Business Name'}</th>
                    <th>{scraperType === 'apollo' ? 'Job Title' : 'Category'}</th>
                    {scraperType === 'google-maps' && <th>Rating</th>}
                    <th>Phone</th>
                    <th>Emails</th>
                    <th>{scraperType === 'apollo' ? 'LinkedIn' : 'Website'}</th>
                    <th>{scraperType === 'google-maps' && 'Address'}</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead, index) => {
                    const emailStr = lead.email || lead.personal_email;
                    const emailsArr = lead.emails || [];
                    const name = lead.title || lead.company || lead.company_name || (lead.first_name ? `${lead.first_name} ${lead.last_name || ''}` : 'N/A');
                    const link = lead.url || lead.website || lead.linkedin_url;
                    
                    return (
                      <tr key={index}>
                        <td style={{ fontWeight: 500 }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            {link ? (
                              <a href={link} target="_blank" rel="noopener noreferrer" className="link">
                                {name}
                              </a>
                            ) : (
                              name
                            )}
                            {scraperType === 'apollo' && lead.company_name && lead.first_name && (
                              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                                @ {lead.company_name}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>{lead.categoryName || lead.job_title || 'N/A'}</td>
                        
                        {scraperType === 'google-maps' && (
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <Star size={14} color="#fbbf24" />
                              {lead.totalScore ? lead.totalScore.toFixed(1) : 'N/A'} 
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                                ({lead.reviewsCount || 0})
                              </span>
                            </div>
                          </td>
                        )}
                        
                        <td>
                          {lead.phone ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Phone size={14} color="var(--text-muted)" />
                              <a href={`tel:${lead.phoneUnformatted || lead.phone}`} className="link">
                                {lead.phone}
                              </a>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>N/A</span>
                          )}
                        </td>
                        
                        <td>
                          {emailStr || emailsArr.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.85rem' }}>
                              {emailStr && <span>{emailStr}</span>}
                              {emailsArr.map((em, idx) => (
                                <span key={idx}>{em}</span>
                              ))}
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>N/A</span>
                          )}
                        </td>
                        
                        <td>
                          {link ? (
                            <a href={link} target="_blank" rel="noopener noreferrer" className="link" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              {scraperType === 'apollo' ? 'Profile' : 'Visit'} <ExternalLink size={14} />
                            </a>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>N/A</span>
                          )}
                        </td>
                        
                        {scraperType === 'google-maps' && (
                          <td style={{ maxWidth: '250px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={lead.address}>
                            {lead.address || 'N/A'}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Empty State */}
        {!isLoading && leads.length === 0 && !error && (
          <div className="empty-state">
            <Inbox />
            <h3>No Leads Yet</h3>
            <p>Configure your search and click "Generate Leads" to populate this dashboard.</p>
          </div>
        )}
      </main>

      <footer style={{ textAlign: 'center', marginTop: 'auto', paddingTop: '3rem', paddingBottom: '1rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
        <p>Powered by <strong style={{ color: 'var(--text-primary)' }}>Tejantra</strong></p>
      </footer>
    </div>
  );
}

export default App;
