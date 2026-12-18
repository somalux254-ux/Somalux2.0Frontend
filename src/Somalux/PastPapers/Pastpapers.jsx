import React, { useCallback, useEffect, useMemo, useRef, useState, Suspense } from 'react';
import { Document, Page } from 'react-pdf';
import { motion, AnimatePresence } from 'framer-motion';
import { FiChevronLeft, FiChevronDown, FiCheck, FiFileText, FiX, FiBook } from 'react-icons/fi';
import { FaSearch } from 'react-icons/fa';
import { supabase } from '../Books/supabaseClient';
import {
  fetchPastPapers,
  subscribeToPastPapers,
  getPastPaperSignedUrl
} from './pastPapersApi';
import { fetchUniversities } from '../Admin/Universities/campusApi';
import { AuthModal } from '../../auth/AuthModal';
import SimpleScrollReader from '../Reader/SimpleScrollReader/SimpleScrollReader';
import { pushBackAction, popBackAction } from '../Services/backNavigation';
import './Pastpapers.css';

const PAGE_SIZE = 20;
const TBA_UNIVERSITY_ID = 'exams-tba';

const transformPaper = (paper) => ({
  id: paper.id,
  title: paper.title || `${paper.unit_code || ''} - ${paper.unit_name || ''}`,
  course: paper.unit_name || paper.title || '',
  courseCode: paper.unit_code || '',
  faculty: paper.faculty || 'Unknown',
  university: paper.universities?.name || paper.university || 'Unknown',
  year: paper.year,
  semester: paper.semester,
  examType: paper.exam_type,
  university_id: paper.university_id,
  downloads_count: paper.downloads_count || 0,
  file_url: paper.file_url,
  downloadUrl: null,
  created_at: paper.created_at
});

const transformPapers = (papers) => (papers || []).map(transformPaper);

const formatName = (name) => {
  if (String(name || '').trim().toLowerCase() === 'exams tba') return 'Exams TBA';
  return String(name || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word
      .split('-')
      .map((part) => part ? `${part[0].toUpperCase()}${part.slice(1)}` : part)
      .join('-'))
    .join(' ');
};

export const PaperPanel = ({ headerSearchTerm, onHeaderSearchChange }) => {
  const [papers, setPapers] = useState([]);
  const [universities, setUniversities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [universityLoading, setUniversityLoading] = useState(false);
  const [error, setError] = useState('');

  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authOpen, setAuthOpen] = useState(false);
  const [authAction, setAuthAction] = useState('view');

  const [selectedUniversity, setSelectedUniversity] = useState(null);
  const [universityFilter, setUniversityFilter] = useState('');
  const [universitySearch, setUniversitySearch] = useState('');
  const [facultyFilter, setFacultyFilter] = useState('');
  const [showFaculties, setShowFaculties] = useState(false);
  const [facultySearch, setFacultySearch] = useState('');

  const [searchTerm, setLocalSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [sortBy, setSortBy] = useState('default');
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [paperTotal, setPaperTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  const [selectedPaper, setSelectedPaper] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showReader, setShowReader] = useState(false);
  const [readerUrl, setReaderUrl] = useState(null);

  const searchTermRef = useRef(searchTerm);
  searchTermRef.current = searchTerm;
  const setSearchTerm = useCallback((nextTerm) => {
    const value = typeof nextTerm === 'function' ? nextTerm(searchTermRef.current) : nextTerm;
    setLocalSearchTerm(value);
    onHeaderSearchChange?.(value);
  }, [onHeaderSearchChange]);

  useEffect(() => {
    if (headerSearchTerm !== undefined && headerSearchTerm !== searchTerm) {
      setLocalSearchTerm(headerSearchTerm);
    }
  }, [headerSearchTerm, searchTerm]);

  const requireAuth = useCallback((action = 'view') => {
    if (authLoading) return false;
    if (!user) {
      setAuthAction(action);
      setAuthOpen(true);
      return false;
    }
    return true;
  }, [authLoading, user]);

  useEffect(() => {
    let profileSubscription;

    const applySession = async (session) => {
      if (!session?.user) {
        setUser(null);
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('subscription_tier, role, display_name, full_name')
        .eq('id', session.user.id)
        .single();

      setUser({
        ...session.user,
        subscription_tier: profile?.subscription_tier || 'basic',
        role: profile?.role || 'viewer',
        display_name: profile?.full_name || profile?.display_name || session.user.email?.split('@')[0] || 'User'
      });
    };

    supabase.auth.getUser().then(({ data }) => {
      applySession(data?.user ? { user: data.user } : null);
      setAuthLoading(false);
    }).catch(() => {
      setUser(null);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      applySession(session);
      setAuthLoading(false);
      if (session?.user) setAuthOpen(false);
    });

    return () => {
      listener?.subscription?.unsubscribe();
      if (profileSubscription?.unsubscribe) profileSubscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim().toLowerCase());
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const loadUniversities = useCallback(async () => {
    try {
      const cached = localStorage.getItem('cachedUniversities');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Date.now() - parsed.timestamp < 30 * 60 * 1000) {
          setUniversities(parsed.data || []);
          setLoading(false);
        }
      }

      const all = [];
      let page = 1;
      let hasMore = true;

      while (hasMore) {
        const { data = [] } = await fetchUniversities({
          page,
          pageSize: 100,
          includeCount: false,
          columns: 'id, name, location'
        });
        all.push(...data);
        if (page === 1) {
          setUniversities(all.slice());
          setLoading(false);
        }
        hasMore = data.length === 100;
        page += 1;
      }

      let unassignedPaperCount = 0;
      try {
        const result = await fetchPastPapers({
          page: 1,
          pageSize: 1,
          unassignedOnly: true,
          forceRefresh: true,
          columns: 'id'
        });
        unassignedPaperCount = result.count || 0;
      } catch (_) {}
      const visibleUniversities = unassignedPaperCount > 0
        ? [...all, { id: TBA_UNIVERSITY_ID, name: 'Exams TBA', location: '' }]
        : all;
      setUniversities(visibleUniversities);
      localStorage.setItem('cachedUniversities', JSON.stringify({ data: visibleUniversities, timestamp: Date.now() }));
    } catch (loadError) {
      setError(loadError?.message || 'Could not load universities.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadUniversityPapers = useCallback(async (universityId, forceRefresh = false) => {
    if (!universityId) return;

    setError('');
    setUniversityLoading(true);

    try {
      const cacheKey = `universityExamPapers:v2:${universityId}`;
      if (!forceRefresh) {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
        if (cached?.papers && Date.now() - (cached.cachedAt || 0) < 24 * 60 * 60 * 1000) {
          setPapers(cached.papers);
          setPaperTotal(cached.total || cached.papers.length);
          setCurrentPage(1);
          setUniversityLoading(false);
          return;
        }
      }

      const isTbaBucket = String(universityId) === TBA_UNIVERSITY_ID;
      const response = await fetchPastPapers({
        page: 1,
        pageSize: PAGE_SIZE,
        universityId: isTbaBucket ? null : universityId,
        unassignedOnly: isTbaBucket,
        forceRefresh,
        columns: 'id, unit_code, unit_name, faculty, file_url, year, semester, exam_type, created_at, title, university_id'
      });

      const transformed = transformPapers(response.data || []);
      const total = Math.max(Number(response.count) || 0, transformed.length);
      setPapers(transformed);
      setPaperTotal(total);
      setCurrentPage(1);

      localStorage.setItem(cacheKey, JSON.stringify({
        papers: transformed,
        total,
        cachedAt: Date.now()
      }));
    } catch (loadError) {
      setPapers([]);
      setError(loadError?.message || 'Could not load past papers.');
    } finally {
      setUniversityLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUniversities();
  }, [loadUniversities]);

  useEffect(() => {
    if (!subscribeToPastPapers) return undefined;
    const subscription = subscribeToPastPapers(() => {
      if (selectedUniversity?.id) {
        localStorage.removeItem(`universityExamPapers:v2:${selectedUniversity.id}`);
        loadUniversityPapers(selectedUniversity.id, true);
      }
    });
    return () => subscription?.unsubscribe?.();
  }, [loadUniversityPapers, selectedUniversity?.id]);

  const filteredUniversities = useMemo(() => {
    const query = universitySearch.trim().toLowerCase();
    return universities.filter((university) =>
      !query ||
      university.name?.toLowerCase().includes(query) ||
      university.location?.toLowerCase().includes(query)
    );
  }, [universities, universitySearch]);

  const universityFaculties = useMemo(() => {
    const names = new Set();
    papers.forEach((paper) => {
      if (paper.faculty && paper.faculty !== 'Unknown') names.add(paper.faculty);
    });
    return [...names].sort();
  }, [papers]);

  const filteredFaculties = useMemo(() => {
    const query = facultySearch.trim().toLowerCase();
    return universityFaculties.filter((faculty) => !query || faculty.toLowerCase().includes(query));
  }, [universityFaculties, facultySearch]);

  const filteredPapers = useMemo(() => {
    let result = papers.slice();

    if (facultyFilter) {
      result = result.filter((paper) => paper.faculty?.toLowerCase() === facultyFilter.toLowerCase());
    }

    if (debouncedSearch) {
      result = result.filter((paper) => {
        const semesterText = String(paper.semester || '').toLowerCase();
        const searchable = [
          paper.title,
          paper.course,
          paper.courseCode,
          paper.faculty,
          paper.university,
          paper.year,
          semesterText,
          paper.examType
        ].join(' ').toLowerCase();
        return searchable.includes(debouncedSearch);
      });
    }

    if (activeFilter === 'recent') {
      const recentYear = new Date().getFullYear() - 2;
      result = result.filter((paper) => Number(paper.year) >= recentYear);
    }

    if (sortBy === 'title') result.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    if (sortBy === 'title-desc') result.sort((a, b) => (b.title || '').localeCompare(a.title || ''));
    if (sortBy === 'course') result.sort((a, b) => (a.course || '').localeCompare(b.course || ''));
    if (sortBy === 'course-desc') result.sort((a, b) => (b.course || '').localeCompare(a.course || ''));
    if (sortBy === 'year') result.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
    if (sortBy === 'year-asc') result.sort((a, b) => (Number(a.year) || 0) - (Number(b.year) || 0));

    return result;
  }, [papers, facultyFilter, debouncedSearch, activeFilter, sortBy]);

  const totalPages = useMemo(() => {
    if (paperTotal > 0) return Math.max(1, Math.ceil(paperTotal / PAGE_SIZE));
    return Math.max(1, Math.ceil(filteredPapers.length / PAGE_SIZE));
  }, [paperTotal, filteredPapers.length]);

  const displayedPapers = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredPapers.slice(start, start + PAGE_SIZE);
  }, [filteredPapers, currentPage]);

  const openUniversity = useCallback((university) => {
    setSelectedUniversity(university);
    setUniversityFilter(university.name);
    setFacultyFilter('');
    setShowFaculties(false);
    setSearchTerm('');
    setCurrentPage(1);
    loadUniversityPapers(university.id);
  }, [loadUniversityPapers, setSearchTerm]);

  const goBackToUniversities = useCallback(() => {
    setSelectedUniversity(null);
    setUniversityFilter('');
    setFacultyFilter('');
    setShowFaculties(false);
    setSearchTerm('');
    setPapers([]);
    setPaperTotal(0);
  }, [setSearchTerm]);

  const goBackFromFaculties = useCallback(() => {
    setShowFaculties(false);
  }, []);

  const handleNativeBack = useCallback(() => {
    if (showReader) {
      setShowReader(false);
      setReaderUrl(null);
      return;
    }
    if (selectedPaper) {
      setSelectedPaper(null);
      setPreviewLoading(false);
      return;
    }
    if (showFaculties) {
      setShowFaculties(false);
      return;
    }
    if (universityFilter) {
      goBackToUniversities();
    }
  }, [showReader, selectedPaper, showFaculties, universityFilter, goBackToUniversities]);

  useEffect(() => {
    if (!showReader && !selectedPaper && !showFaculties && !universityFilter) return undefined;
    pushBackAction(handleNativeBack);
    return () => popBackAction(handleNativeBack);
  }, [handleNativeBack, showReader, selectedPaper, showFaculties, universityFilter]);

  const openPaper = useCallback(async (paper) => {
    if (!requireAuth('view')) return;

    const directUrl = paper.file_url && /^https?:\/\//i.test(paper.file_url) ? paper.file_url : null;
    setPreviewLoading(true);
    setSelectedPaper({ ...paper, downloadUrl: directUrl });

    if (!directUrl) {
      try {
        const signedUrl = await getPastPaperSignedUrl(paper.id);
        setSelectedPaper((current) => current?.id === paper.id ? { ...current, downloadUrl: signedUrl } : current);
        setPreviewLoading(false);
      } catch {
        setPreviewLoading(false);
      }
    } else {
      setPreviewLoading(false);
    }
  }, [requireAuth]);

  const openReader = useCallback(async (paper) => {
    if (!requireAuth('view')) return;

    try {
      const url = paper.downloadUrl || paper.file_url || await getPastPaperSignedUrl(paper.id);
      if (!url) return;
      setSelectedPaper((current) => current?.id === paper.id ? { ...current, downloadUrl: url } : current);
      setReaderUrl(url);
      setShowReader(true);
    } catch {
      setError('Could not open this past paper.');
    }
  }, [requireAuth]);

  const loadNextPage = useCallback(async () => {
    const nextPage = currentPage + 1;
    if (nextPage > totalPages || loadingMore || universityLoading) return;

    if (selectedUniversity?.id && papers.length < nextPage * PAGE_SIZE) {
      setLoadingMore(true);
      try {
        const isTbaBucket = String(selectedUniversity.id) === TBA_UNIVERSITY_ID;
        const response = await fetchPastPapers({
          page: nextPage,
          pageSize: PAGE_SIZE,
          universityId: isTbaBucket ? null : selectedUniversity.id,
          unassignedOnly: isTbaBucket,
          columns: 'id, unit_code, unit_name, faculty, file_url, year, semester, exam_type, created_at, title, university_id'
        });
        const nextPapers = transformPapers(response.data || []);
        setPapers((current) => {
          const combined = [...current, ...nextPapers];
          localStorage.setItem(`universityExamPapers:v2:${selectedUniversity.id}`, JSON.stringify({
            papers: combined,
            total: paperTotal,
            cachedAt: Date.now()
          }));
          return combined;
        });
        setCurrentPage(nextPage);
      } catch {
        setError('Could not load more past papers.');
      } finally {
        setLoadingMore(false);
      }
      return;
    }

    setCurrentPage(nextPage);
  }, [currentPage, totalPages, loadingMore, universityLoading, selectedUniversity?.id, papers.length, paperTotal]);

  if (loading && universities.length === 0 && papers.length === 0) {
    return (
      <div className="containerpast">
        <div className="exam-loading-statepast" role="status">
          <span className="exam-loading-spinnerpast" aria-hidden="true" />
          <span>Loading universities...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="containerpast" style={{ display: 'flex', flexDirection: 'column' }}>
      {!universityFilter ? (
        <>
          <div className="controlspast university-search-rowpast">
            <div className="search-containerpast">
              <span className="search-iconpast" aria-hidden="true"><FaSearch size={14} /></span>
              <input
                type="text"
                placeholder="Search universities..."
                value={universitySearch}
                onFocus={(event) => {
                  if (!user) {
                    event.currentTarget.blur();
                    requireAuth('search');
                  }
                }}
                onChange={(event) => {
                  if (user) setUniversitySearch(event.target.value);
                }}
                className="search-inputpast"
                inputMode="search"
              />
              {universitySearch && (
                <button onClick={() => setUniversitySearch('')} className="clear-buttonpast" aria-label="Clear university search">
                  <FiX size={16} />
                </button>
              )}
            </div>
          </div>

          {filteredUniversities.length > 0 ? (
            <div className="gridpast university-gridpast">
              <AnimatePresence>
                {filteredUniversities.map((university) => (
                  <motion.button
                    key={university.id}
                    type="button"
                    className="paper-cardpast university-cardpast"
                    onClick={() => openUniversity(university)}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                  >
                    <div className="card-contentpast" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '72px' }}>
                      <h3 style={{ margin: 0, fontSize: '0.8rem', color: '#e9edef' }}>{formatName(university.name)}</h3>
                    </div>
                  </motion.button>
                ))}
              </AnimatePresence>
            </div>
          ) : (
            <div className="empty-statepast">
              <h3>No universities found</h3>
            </div>
          )}
        </>
      ) : showFaculties ? (
        <div className="containerpast">
          <div className="faculty-header-past">
            <button onClick={goBackFromFaculties} className="back-button-past" aria-label="Back to past papers">
              <FiChevronLeft size={22} strokeWidth={3} />
            </button>
            <div className="faculty-header-copy-past">
              <h1>{formatName(universityFilter)} Faculties</h1>
            </div>
          </div>

          <div className="faculty-search-past">
            <div className="faculty-search-input-past">
              <FaSearch className="faculty-search-icon-past" />
              <input
                type="text"
                placeholder="Search faculties..."
                value={facultySearch}
                onChange={(event) => setFacultySearch(event.target.value)}
              />
            </div>
          </div>

          {filteredFaculties.length > 0 ? (
            <div className="gridpast">
              {filteredFaculties.map((faculty) => (
                <motion.button
                  key={faculty}
                  type="button"
                  className="paper-cardpast"
                  onClick={() => {
                    setFacultyFilter(faculty);
                    setShowFaculties(false);
                    setActiveFilter('faculty');
                    setCurrentPage(1);
                  }}
                >
                  <div className="card-header-pastpast" style={{ height: '120px', background: 'linear-gradient(135deg, #1a47a0, #2563eb)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ fontSize: '48px', fontWeight: '700', color: 'rgba(255,255,255,0.3)' }}>{faculty.substring(0, 1)}</span>
                  </div>
                  <div className="card-contentpast"><h3 style={{ color: '#e9edef' }}>{faculty}</h3></div>
                </motion.button>
              ))}
            </div>
          ) : (
            <div className="empty-statepast"><h3>No faculties found</h3></div>
          )}
        </div>
      ) : universityLoading ? (
        <div className="empty-statepast exam-loading-statepast" role="status">
          <span className="exam-loading-spinnerpast" aria-hidden="true" />
          <span>Loading exams...</span>
        </div>
      ) : error ? (
        <div className="empty-statepast" role="alert">
          <p>{error}</p>
          <button className="reset-filterspast" onClick={() => selectedUniversity && loadUniversityPapers(selectedUniversity.id, true)}>Retry</button>
        </div>
      ) : (
        <>
          <div className="controlsBKP paper-search-controls">
            <button onClick={goBackToUniversities} className="back-button-past" aria-label="Back to universities">
              <FiChevronLeft size={20} />
            </button>

            <div className="search-containerBKP paper-search-container">
              <span className="search-iconBKP"><FaSearch size={14} /></span>
              <input
                type="text"
                placeholder="Search papers by course, code or faculty..."
                value={searchTerm}
                onFocus={(event) => {
                  if (!user) {
                    event.currentTarget.blur();
                    requireAuth('search');
                  }
                }}
                onChange={(event) => {
                  if (user) setSearchTerm(event.target.value);
                }}
                className="search-inputBKP"
                inputMode="search"
              />
              {searchTerm && (
                <button onClick={() => setSearchTerm('')} className="clear-buttonBKP" aria-label="Clear paper search"><FiX size={16} /></button>
              )}
            </div>

            <div className="filter-wrapperpast">
              <button
                type="button"
                className={`paper-filter-selectpast ${showFilters ? 'activepast' : ''}`}
                onClick={() => setShowFilters((current) => !current)}
              >
                <span>{activeFilter === 'recent' ? 'Recent' : activeFilter === 'faculty' ? 'Faculty' : 'All'}</span>
                <FiChevronDown size={17} />
              </button>

              {showFilters && (
                <div className="paper-filter-menupast">
                  <button type="button" onClick={() => { setActiveFilter('all'); setFacultyFilter(''); setShowFilters(false); }}>
                    All Papers {activeFilter === 'all' && <FiCheck size={14} />}
                  </button>
                  {universityFaculties.length > 0 && (
                    <button type="button" onClick={() => { setShowFaculties(true); setShowFilters(false); }}>
                      Browse Faculty
                    </button>
                  )}
                  <button type="button" onClick={() => { setActiveFilter('recent'); setShowFilters(false); }}>
                    Recent Papers {activeFilter === 'recent' && <FiCheck size={14} />}
                  </button>
                  {['title', 'title-desc', 'course', 'course-desc', 'year', 'year-asc'].map((sort) => (
                    <button
                      key={sort}
                      type="button"
                      onClick={() => { setSortBy(sort); setShowFilters(false); }}
                    >
                      {sort === 'title' ? 'Title (A-Z)' : sort === 'title-desc' ? 'Title (Z-A)' : sort === 'course' ? 'Course (A-Z)' : sort === 'course-desc' ? 'Course (Z-A)' : sort === 'year' ? 'Year (Newest)' : 'Year (Oldest)'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {displayedPapers.length > 0 ? (
            <div className="gridpast paper-results-gridpast">
              {displayedPapers.map((paper) => (
                <motion.div key={paper.id} className="paper-cardpast" onClick={() => openPaper(paper)} layout>
                  <div className="paper-snapshotpast">
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                      <FiFileText size={24} />
                      <span style={{ fontSize: '0.75rem' }}>{paper.courseCode || paper.course || 'Paper'}</span>
                    </div>
                  </div>
                  <div className="card-contentpast">
                    <h3 className="paper-titlepast">{paper.course || paper.title}</h3>
                    <div style={{ color: '#8696a0', fontSize: '0.65rem' }}>
                      {[paper.faculty, paper.year, paper.semester ? `Sem ${paper.semester}` : '', paper.examType].filter(Boolean).join(' • ')}
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="empty-statepast"><h3>No past papers found</h3></div>
          )}

          {totalPages > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', padding: '16px' }}>
              <button className="reset-filterspast" disabled={currentPage <= 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}>Previous</button>
              <span style={{ color: '#8696a0', fontSize: '0.85rem' }}>{currentPage} / {totalPages}</span>
              <button className="reset-filterspast" aria-label={loadingMore ? 'Loading exams' : undefined} aria-busy={loadingMore} disabled={currentPage >= totalPages || loadingMore} onClick={loadNextPage}>
                {loadingMore ? <span className="exam-loading-spinnerpast" aria-hidden="true" /> : 'Next'}
              </button>
            </div>
          )}
        </>
      )}

      {selectedPaper && user && (
        <div className="modal-overlaypast" onClick={() => setSelectedPaper(null)}>
          <div className="modal-contentpast" onClick={(event) => event.stopPropagation()}>
            <button className="close-buttonpast" onClick={() => setSelectedPaper(null)} aria-label="Close"><FiX size={24} /></button>
            <div className="modal-bodyBKP paper-details-bodypast" style={{ padding: 0 }}>
              <div className="paper-preview-stagepast" style={{ display: 'flex', justifyContent: 'center' }}>
                {selectedPaper.downloadUrl ? (
                  <div className="paper-previewpast" style={{ width: '100%', maxWidth: '400px', minHeight: '500px', background: '#121a1f', position: 'relative' }}>
                    <Suspense fallback={<div style={{ minHeight: '500px' }} />}>
                      <Document file={selectedPaper.downloadUrl} loading="" onLoadError={() => setPreviewLoading(false)}>
                        <Page pageNumber={1} width={380} renderTextLayer={false} renderAnnotationLayer={false} loading="" onRenderSuccess={() => setPreviewLoading(false)} />
                      </Document>
                    </Suspense>
                    {previewLoading && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#8696a0', background: 'rgba(18,26,31,.82)' }}>Loading preview...</div>}
                  </div>
                ) : (
                  <div className="paper-previewpast" style={{ width: '100%', maxWidth: '400px', height: '500px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#121a1f' }}>
                    <FiFileText size={80} style={{ color: '#6366f1' }} />
                    <h2 style={{ color: '#e9edef' }}>{selectedPaper.title}</h2>
                  </div>
                )}
              </div>
            </div>
            <div className="modal-actionspast">
              <button className="btn-readBKP btn-action-primaryBKP" onClick={() => openReader(selectedPaper)}><FiBook size={16} /> Read</button>
            </div>
          </div>
        </div>
      )}

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} onSuccess={() => setAuthOpen(false)} action={authAction} />

      {showReader && selectedPaper && readerUrl && (
        <SimpleScrollReader
          src={readerUrl}
          readerClassName="ssr-past-paper-reader"
          cacheKey={`paper:${selectedPaper.id}`}
          title={selectedPaper.title}
          author={selectedPaper.courseCode || ''}
          sampleText={`${selectedPaper.university} - ${selectedPaper.year}`}
          onClose={() => {
            setShowReader(false);
            setReaderUrl(null);
          }}
        />
      )}
    </div>
  );
};
